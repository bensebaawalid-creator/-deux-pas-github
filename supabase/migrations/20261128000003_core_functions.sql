-- À Deux Pas — logique métier (schéma privé « app »).
-- Ces fonctions ne sont jamais exposées directement : elles sont appelées par la
-- fonction Edge (connexion serveur) ou par les RPC publiques contrôlées.
-- Les erreurs métier sont levées avec un message égal à un code stable
-- (voir supabase/functions/_shared/domain.ts : ERROR_CODES).

-- ---------------------------------------------------------------------------
-- Outils
-- ---------------------------------------------------------------------------
create or replace function app.setting(p_key text) returns jsonb
language sql stable set search_path = pg_catalog as $$
  select value from app.settings where key = p_key
$$;

create or replace function app.setting_int(p_key text) returns integer
language sql stable set search_path = pg_catalog as $$
  select (value #>> '{}')::integer from app.settings where key = p_key
$$;

-- Centre de maille (même calcul que _shared/geo.ts : snapToCell).
create or replace function app.snap(p_lat double precision, p_lng double precision, p_m integer,
  out lat double precision, out lng double precision)
language plpgsql immutable set search_path = pg_catalog as $$
declare
  dlat double precision := p_m / 111320.0;
  clat double precision;
  dlng double precision;
begin
  clat := (floor(p_lat / dlat) + 0.5) * dlat;
  dlng := p_m / (111320.0 * greatest(cos(radians(clat)), 0.01));
  lat := round(clat::numeric, 6)::double precision;
  lng := round(((floor(p_lng / dlng) + 0.5) * dlng)::numeric, 6)::double precision;
end $$;

create or replace function app.distance_km(lat1 double precision, lng1 double precision,
  lat2 double precision, lng2 double precision) returns double precision
language sql immutable parallel safe set search_path = pg_catalog as $$
  select 2 * 6371.0088 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))
$$;

-- Mêmes emprises que _shared/geo.ts : FRANCE_BOUNDS.
create or replace function app.in_france(p_lat double precision, p_lng double precision) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select p_lat is not null and p_lng is not null and exists (
    select 1 from (values
      (41.2, -5.5, 51.3, 9.8), (15.8, -61.9, 16.6, -60.9), (17.8, -63.2, 18.2, -62.7),
      (14.3, -61.3, 14.95, -60.75), (2.0, -54.7, 5.9, -51.5), (-21.45, 55.15, -20.8, 55.9),
      (-13.1, 44.9, -12.55, 45.35), (46.7, -56.5, 47.2, -56.0), (-23.0, 163.5, -19.5, 168.2),
      (-28.0, -155.0, -7.5, -134.0), (-14.4, -178.3, -13.1, -176.0)
    ) b(s, w, n, e)
    where p_lat between b.s and b.n and p_lng between b.w and b.e)
$$;

create or replace function app.new_token(p_prefix text) returns text
language sql volatile set search_path = pg_catalog as $$
  select p_prefix || '_' || translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_')
$$;

create or replace function app.token_hash(p_token text) returns bytea
language sql immutable set search_path = pg_catalog as $$
  select extensions.digest(convert_to(coalesce(p_token, ''), 'UTF8'), 'sha256')
$$;

create or replace function app.need_expiry(p_category text, p_from timestamptz) returns timestamptz
language sql stable set search_path = pg_catalog as $$
  select p_from + make_interval(hours => c.ttl_hours) from app.categories c where c.code = p_category
$$;

create or replace function app.count_usage(p_metric text, p_n integer default 1) returns void
language sql volatile set search_path = pg_catalog as $$
  insert into app.usage_counters (day, metric, value) values (current_date, p_metric, p_n)
  on conflict (day, metric) do update set value = app.usage_counters.value + excluded.value
$$;

-- Limitation de débit par clé (empreinte d'IP tournante ou identifiant d'association).
create or replace function app.hit_rate(p_key text, p_action text) returns void
language plpgsql volatile set search_path = pg_catalog as $$
declare
  lim jsonb := app.setting('rate_limits') -> p_action;
  n_hour integer;
  n_day integer;
begin
  if p_key is null or length(p_key) < 8 then
    raise exception 'bad_request' using detail = 'rate key required';
  end if;
  if lim is null then
    raise exception 'bad_request' using detail = 'unknown rate action';
  end if;
  insert into app.rate_limits (key, action, bucket_start, count)
  values (p_key, p_action, date_trunc('hour', now()), 1)
  on conflict (key, action, bucket_start) do update set count = app.rate_limits.count + 1
  returning count into n_hour;
  select coalesce(sum(count), 0) into n_day from app.rate_limits
  where key = p_key and action = p_action and bucket_start > now() - interval '24 hours';
  if n_hour > (lim ->> 'hour')::integer or n_day > (lim ->> 'day')::integer then
    raise exception 'rate_limited';
  end if;
end $$;

create or replace function app.audit(p_actor uuid, p_role text, p_action text,
  p_target_type text, p_target_id text, p_details jsonb default '{}') returns void
language sql volatile set search_path = pg_catalog as $$
  insert into app.audit_log (actor, actor_role, action, target_type, target_id, details)
  values (p_actor, p_role, p_action, p_target_type, p_target_id, coalesce(p_details, '{}'))
$$;

-- ---------------------------------------------------------------------------
-- Visibilité publique d'un besoin
-- ---------------------------------------------------------------------------
create or replace function app.need_is_live(p_need app.needs, p_report app.reports) returns boolean
language sql stable set search_path = pg_catalog as $$
  select p_report.moderation = 'published' and p_need.status <> 'expired' and p_need.expires_at > now()
$$;

-- Libère un besoin « aide prévue » lorsqu'aucune promesse n'est plus en cours.
create or replace function app.release_need(p_need uuid) returns void
language sql volatile set search_path = pg_catalog as $$
  update app.needs n set status = 'active'
  where n.id = p_need and n.status = 'planned'
    and not exists (select 1 from app.help_intents h
                    where h.need_id = n.id and h.status = 'declared' and h.expires_at > now())
$$;

-- Applique une aide déclarée apportée (quantité) sur un besoin.
create or replace function app.apply_delivery(p_intent uuid) returns void
language plpgsql volatile set search_path = pg_catalog as $$
declare
  i app.help_intents;
  n app.needs;
  r app.reports;
begin
  select * into i from app.help_intents where id = p_intent;
  select * into n from app.needs where id = i.need_id for update;
  select * into r from app.reports where id = n.report_id;
  update app.needs set delivered_qty = delivered_qty + i.quantity where id = n.id
    returning * into n;
  if r.beneficiaries is null or n.delivered_qty >= r.beneficiaries then
    update app.needs set status = 'delivered' where id = n.id;
  elsif exists (select 1 from app.help_intents h where h.need_id = n.id and h.status = 'declared'
                and h.expires_at > now()) then
    update app.needs set status = 'planned' where id = n.id;
  else
    update app.needs set status = 'active' where id = n.id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Création d'un signalement
-- p : { lat, lng, categories[], beneficiaries?, comment?, phone?, phone_consent?,
--       reporter: 'citizen'|'beneficiary', consent?, city_name?, city_code?,
--       is_demo? (réservé au chargement de démonstration) }
-- ---------------------------------------------------------------------------
create or replace function app.create_report(p jsonb, p_rate_key text, p_association uuid default null)
returns jsonb
language plpgsql volatile set search_path = pg_catalog as $$
declare
  v_lat double precision;
  v_lng double precision;
  v_source text;
  v_consent boolean;
  v_cats text[];
  v_cat text;
  v_benef integer;
  v_comment text;
  v_phone text;
  v_flags text[];
  v_prec integer;
  v_cell record;
  v_report uuid;
  v_token text;
  v_moderation text;
  v_existing record;
  v_merged jsonb := '[]';
  v_new_cats text[] := '{}';
  v_need_ids uuid[] := '{}';
  v_is_demo boolean := coalesce((p ->> 'is_demo')::boolean, false);
  v_city_name text := nullif(left(trim(coalesce(p ->> 'city_name', '')), 80), '');
  v_city_code text := nullif(trim(coalesce(p ->> 'city_code', '')), '');
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'bad_request'; end if;

  -- Position (obligatoire) — arrondie immédiatement, jamais stockée telle quelle.
  begin
    v_lat := (p ->> 'lat')::double precision;
    v_lng := (p ->> 'lng')::double precision;
  exception when others then
    raise exception 'bad_request';
  end;
  if not app.in_france(v_lat, v_lng) then raise exception 'out_of_area'; end if;

  -- Catégories (obligatoire, au moins une, toutes actives)
  if jsonb_typeof(p -> 'categories') <> 'array' then raise exception 'invalid_category'; end if;
  select array_agg(distinct c) into v_cats from jsonb_array_elements_text(p -> 'categories') c;
  if v_cats is null or cardinality(v_cats) = 0 or cardinality(v_cats) > 7 then
    raise exception 'invalid_category';
  end if;
  if exists (select 1 from unnest(v_cats) c
             where not exists (select 1 from app.categories k where k.code = c and k.enabled)) then
    raise exception 'invalid_category';
  end if;

  -- Nombre estimé (facultatif)
  if p ? 'beneficiaries' and jsonb_typeof(p -> 'beneficiaries') <> 'null' then
    begin
      v_benef := (p ->> 'beneficiaries')::integer;
    exception when others then
      raise exception 'invalid_beneficiaries';
    end;
    if v_benef < 1 or v_benef > 50 then raise exception 'invalid_beneficiaries'; end if;
  end if;

  -- Commentaire public (facultatif) : aucune coordonnée personnelle.
  v_comment := nullif(trim(regexp_replace(coalesce(p ->> 'comment', ''), '[[:cntrl:]]', ' ', 'g')), '');
  if v_comment is not null and char_length(v_comment) > 280 then raise exception 'comment_too_long'; end if;
  if app.text_blocked(v_comment) then raise exception 'comment_contact_info'; end if;
  v_flags := app.text_flags(v_comment);

  -- Téléphone privé (facultatif) : accord explicite du titulaire obligatoire.
  v_phone := nullif(regexp_replace(coalesce(p ->> 'phone', ''), '[[:space:].()-]', '', 'g'), '');
  if v_phone is not null then
    if v_phone ~ '^00[1-9][0-9]{7,14}$' then v_phone := '+' || substr(v_phone, 3); end if;
    if not (v_phone ~ '^0[1-9][0-9]{8}$' or v_phone ~ '^\+[1-9][0-9]{7,14}$') then
      raise exception 'phone_invalid';
    end if;
    if coalesce((p ->> 'phone_consent')::boolean, false) is not true then
      raise exception 'phone_consent_required';
    end if;
  end if;

  if v_city_name is not null and cardinality(app.text_flags(v_city_name)) > 0 then v_city_name := null; end if;
  if v_city_code is not null and v_city_code !~ '^[0-9][0-9AB][0-9]{3}$' then v_city_code := null; end if;

  -- Source et accord
  if p_association is not null then
    v_source := 'association';
    v_consent := coalesce((p ->> 'consent')::boolean, false);
  else
    v_source := case when p ->> 'reporter' = 'beneficiary' then 'beneficiary' else 'citizen' end;
    v_consent := v_source = 'beneficiary' or coalesce((p ->> 'consent')::boolean, false);
  end if;

  -- Anti-abus
  perform app.hit_rate(p_rate_key, case when p_association is null then 'report' else 'assoc' end);

  -- Maille : large pour une alerte sans accord.
  v_prec := case when v_consent or v_source = 'association'
                 then app.setting_int('cell_m_consented') else app.setting_int('cell_m_anonymous') end;
  select * into v_cell from app.snap(v_lat, v_lng, v_prec);

  -- Dédoublonnage : un besoin identique déjà actif dans la même zone est reconfirmé.
  foreach v_cat in array v_cats loop
    select n.id as need_id, n.report_id into v_existing
    from app.needs n join app.reports r on r.id = n.report_id
    where n.category = v_cat and n.status in ('active','planned') and n.expires_at > now()
      and r.moderation in ('published','pending') and r.is_demo = v_is_demo
      and r.cell_lat between v_cell.lat - 0.05 and v_cell.lat + 0.05
      and app.distance_km(r.cell_lat, r.cell_lng, v_cell.lat, v_cell.lng) * 1000
          < greatest(r.precision_m, v_prec)
    order by app.distance_km(r.cell_lat, r.cell_lng, v_cell.lat, v_cell.lng)
    limit 1;
    if found then
      update app.needs set last_confirmed_at = now(), confirmations = confirmations + 1,
        expires_at = app.need_expiry(category, now())
      where id = v_existing.need_id;
      v_merged := v_merged || jsonb_build_object('category', v_cat, 'need_id', v_existing.need_id,
                                                 'report_id', v_existing.report_id);
    else
      v_new_cats := v_new_cats || v_cat;
    end if;
  end loop;

  if cardinality(v_new_cats) = 0 then
    return jsonb_build_object('status', 'duplicate', 'merged', v_merged);
  end if;

  v_moderation := case when cardinality(v_flags) > 0 then 'pending' else 'published' end;
  v_token := app.new_token('r');

  insert into app.reports (source, consent, association_id, cell_lat, cell_lng, precision_m,
    city_name, city_code, beneficiaries, comment, moderation, moderation_flags,
    needs_verification, photo_status, manage_token_hash, ip_hash, is_demo)
  values (v_source, v_consent, p_association, v_cell.lat, v_cell.lng, v_prec,
    v_city_name, v_city_code, v_benef, v_comment, v_moderation, v_flags,
    v_source = 'citizen' and not v_consent,
    'none',
    app.token_hash(v_token), p_rate_key, v_is_demo)
  returning id into v_report;

  foreach v_cat in array v_new_cats loop
    insert into app.needs (report_id, category, expires_at)
    values (v_report, v_cat, app.need_expiry(v_cat, now()))
    returning id into v_existing;
    v_need_ids := v_need_ids || v_existing.id;
  end loop;

  if v_phone is not null then
    insert into app.report_contacts (report_id, phone) values (v_report, v_phone);
  end if;

  if v_moderation = 'published' and not v_is_demo then
    insert into app.push_queue (report_id) values (v_report);
  end if;

  return jsonb_build_object(
    'status', v_moderation,
    'report_id', v_report,
    'token', v_token,
    'need_ids', to_jsonb(v_need_ids),
    'merged', v_merged,
    'flags', to_jsonb(v_flags),
    'precision_m', v_prec);
end $$;

-- Enregistre le chemin de la photo une fois stockée (appel serveur uniquement).
create or replace function app.attach_photo(p_report uuid, p_path text) returns void
language sql volatile set search_path = pg_catalog as $$
  update app.reports set photo_path = p_path, photo_status = 'pending'
  where id = p_report and photo_status in ('none','pending')
$$;

-- ---------------------------------------------------------------------------
-- Reconfirmation d'un besoin
-- ---------------------------------------------------------------------------
create or replace function app.reconfirm_need(p_need uuid, p_rate_key text, p_association uuid default null)
returns jsonb
language plpgsql volatile set search_path = pg_catalog as $$
declare
  n app.needs;
  r app.reports;
begin
  select * into n from app.needs where id = p_need for update;
  if not found then raise exception 'not_found'; end if;
  select * into r from app.reports where id = n.report_id;
  if not app.need_is_live(n, r) then raise exception 'not_found'; end if;
  perform app.hit_rate(p_rate_key, case when p_association is null then 'reconfirm' else 'assoc' end);
  update app.needs set
    last_confirmed_at = now(),
    confirmations = confirmations + 1,
    expires_at = app.need_expiry(category, now()),
    confirmed_by_association_at = case when p_association is not null then now() else confirmed_by_association_at end,
    -- « Toujours besoin » après une aide apportée : le besoin redevient actif.
    status = case when status = 'delivered' then 'active' else status end,
    delivered_qty = case when status = 'delivered' then 0 else delivered_qty end
  where id = n.id returning * into n;
  return jsonb_build_object('need_id', n.id, 'status', n.status, 'expires_at', n.expires_at,
                            'last_confirmed_at', n.last_confirmed_at);
end $$;

-- ---------------------------------------------------------------------------
-- Aides : intention, confirmation, annulation, aide spontanée
-- ---------------------------------------------------------------------------
create or replace function app.declare_help(p_need uuid, p_qty integer, p_spontaneous boolean, p_rate_key text)
returns jsonb
language plpgsql volatile set search_path = pg_catalog as $$
declare
  n app.needs;
  r app.reports;
  v_token text;
  v_id uuid;
  v_qty integer := coalesce(p_qty, 1);
begin
  if v_qty < 1 or v_qty > 50 then raise exception 'invalid_quantity'; end if;
  select * into n from app.needs where id = p_need for update;
  if not found then raise exception 'not_found'; end if;
  select * into r from app.reports where id = n.report_id;
  if not app.need_is_live(n, r) then raise exception 'not_found'; end if;
  if not p_spontaneous and n.status = 'delivered' then raise exception 'invalid_state'; end if;
  perform app.hit_rate(p_rate_key, 'help');

  v_token := app.new_token('h');
  if p_spontaneous then
    insert into app.help_intents (need_id, quantity, status, spontaneous, token_hash, delivered_at)
    values (n.id, v_qty, 'delivered', true, app.token_hash(v_token), now()) returning id into v_id;
    perform app.apply_delivery(v_id);
  else
    insert into app.help_intents (need_id, quantity, status, token_hash, expires_at)
    values (n.id, v_qty, 'declared', app.token_hash(v_token),
            now() + make_interval(hours => app.setting_int('help_intent_ttl_hours')))
    returning id into v_id;
    update app.needs set status = 'planned' where id = n.id and status = 'active';
  end if;
  select * into n from app.needs where id = p_need;
  return jsonb_build_object('intent_id', v_id, 'token', v_token, 'need_status', n.status,
    'expires_at', (select expires_at from app.help_intents where id = v_id));
end $$;

-- action : 'deliver' (aide apportée) | 'cancel'
create or replace function app.help_action(p_token text, p_action text, p_qty integer, p_rate_key text)
returns jsonb
language plpgsql volatile set search_path = pg_catalog as $$
declare
  i app.help_intents;
  v_status text;
begin
  perform app.hit_rate(p_rate_key, 'help_action');
  select * into i from app.help_intents where token_hash = app.token_hash(p_token) for update;
  if not found then raise exception 'invalid_token'; end if;
  if i.status <> 'declared' or i.expires_at <= now() then raise exception 'invalid_state'; end if;
  if p_action = 'deliver' then
    if p_qty is not null then
      if p_qty < 1 or p_qty > 50 then raise exception 'invalid_quantity'; end if;
      update app.help_intents set quantity = p_qty where id = i.id;
    end if;
    update app.help_intents set status = 'delivered', delivered_at = now() where id = i.id;
    perform app.apply_delivery(i.id);
  elsif p_action = 'cancel' then
    update app.help_intents set status = 'cancelled' where id = i.id;
    perform app.release_need(i.need_id);
  else
    raise exception 'bad_request';
  end if;
  select status into v_status from app.needs where id = i.need_id;
  return jsonb_build_object('intent_id', i.id, 'need_id', i.need_id, 'need_status', v_status);
end $$;

-- État d'une action personnelle (jeton) — pour la page « Mes actions ».
create or replace function app.token_status(p_token text) returns jsonb
language plpgsql stable set search_path = pg_catalog as $$
declare
  i app.help_intents;
  r app.reports;
begin
  if p_token like 'h\_%' then
    select * into i from app.help_intents where token_hash = app.token_hash(p_token);
    if not found then return null; end if;
    return jsonb_build_object('type', 'help', 'intent_id', i.id, 'need_id', i.need_id,
      'status', case when i.status = 'declared' and i.expires_at <= now() then 'expired' else i.status end,
      'quantity', i.quantity, 'expires_at', i.expires_at, 'corroborated', i.corroborated,
      'report_id', (select report_id from app.needs where id = i.need_id));
  elsif p_token like 'r\_%' then
    select * into r from app.reports where manage_token_hash = app.token_hash(p_token);
    if not found then return null; end if;
    return jsonb_build_object('type', 'report', 'report_id', r.id, 'moderation', r.moderation,
      'needs', coalesce((select jsonb_agg(jsonb_build_object('need_id', n.id, 'category', n.category,
          'status', case when n.expires_at <= now() then 'expired' else n.status end,
          'expires_at', n.expires_at, 'delivered_qty', n.delivered_qty) order by n.category)
        from app.needs n where n.report_id = r.id), '[]'),
      'pending_help', coalesce((select jsonb_agg(jsonb_build_object('intent_id', h.id, 'need_id', h.need_id,
          'quantity', h.quantity, 'corroborated', h.corroborated))
        from app.help_intents h join app.needs n on n.id = h.need_id
        where n.report_id = r.id and h.status = 'delivered' and not h.corroborated), '[]'));
  end if;
  return null;
end $$;

-- Actions de l'auteur d'un signalement (jeton anonyme) :
-- 'reconfirm' | 'resolve_need' (besoin couvert) | 'corroborate' (confirmer une aide reçue) | 'delete'
create or replace function app.report_action(p_token text, p_action text, p_need uuid, p_intent uuid, p_rate_key text)
returns jsonb
language plpgsql volatile set search_path = pg_catalog as $$
declare
  r app.reports;
begin
  perform app.hit_rate(p_rate_key, 'help_action');
  select * into r from app.reports where manage_token_hash = app.token_hash(p_token) for update;
  if not found then raise exception 'invalid_token'; end if;
  if r.moderation in ('removed','rejected') then raise exception 'invalid_state'; end if;

  if p_action = 'reconfirm' then
    update app.needs set last_confirmed_at = now(), confirmations = confirmations + 1,
      expires_at = app.need_expiry(category, now()),
      status = case when status in ('delivered','expired') then 'active' else status end,
      delivered_qty = case when status in ('delivered','expired') then 0 else delivered_qty end
    where report_id = r.id and (p_need is null or id = p_need);
  elsif p_action = 'resolve_need' then
    update app.needs set status = 'delivered' where report_id = r.id and id = p_need and status <> 'expired';
    if not found then raise exception 'not_found'; end if;
  elsif p_action = 'corroborate' then
    update app.help_intents h set corroborated = true, corroborated_by = 'reporter'
    from app.needs n
    where h.id = p_intent and n.id = h.need_id and n.report_id = r.id and h.status = 'delivered';
    if not found then raise exception 'not_found'; end if;
  elsif p_action = 'delete' then
    perform app.remove_report(r.id);
  else
    raise exception 'bad_request';
  end if;
  return jsonb_build_object('report_id', r.id, 'action', p_action, 'ok', true);
end $$;

-- Retrait complet : masquage immédiat et effacement des contenus.
create or replace function app.remove_report(p_report uuid) returns void
language plpgsql volatile set search_path = pg_catalog as $$
declare v_path text;
begin
  select photo_path into v_path from app.reports where id = p_report;
  if v_path is not null then
    insert into app.storage_deletions (path) values (v_path) on conflict do nothing;
  end if;
  update app.reports set moderation = 'removed', comment = null, photo_path = null,
    photo_status = case when photo_status = 'none' then 'none' else 'deleted' end,
    manage_token_hash = null
  where id = p_report;
  update app.needs set status = 'expired', expires_at = least(expires_at, now()) where report_id = p_report;
  update app.help_intents h set status = 'expired' from app.needs n
    where n.id = h.need_id and n.report_id = p_report and h.status = 'declared';
  delete from app.report_contacts where report_id = p_report;
end $$;

-- ---------------------------------------------------------------------------
-- Signalement d'abus / demande de retrait (sans compte)
-- ---------------------------------------------------------------------------
create or replace function app.abuse_report(p_report uuid, p_reason text, p_details text,
  p_rate_key text, p_association uuid default null) returns jsonb
language plpgsql volatile set search_path = pg_catalog as $$
declare
  r app.reports;
  v_hidden boolean := false;
  v_distinct integer;
begin
  select * into r from app.reports where id = p_report for update;
  if not found or r.moderation in ('removed','rejected') then raise exception 'not_found'; end if;
  if p_reason is null or p_reason not in ('identifying','personal_data','removal_request','obsolete','abusive','other') then
    raise exception 'bad_request';
  end if;
  perform app.hit_rate(p_rate_key, case when p_association is null then 'abuse' else 'assoc' end);
  insert into app.abuse_reports (report_id, reason, details, ip_hash, association_id)
  values (r.id, p_reason, nullif(left(trim(coalesce(p_details, '')), 500), ''), p_rate_key, p_association);

  select count(distinct coalesce(ip_hash, association_id::text)) into v_distinct
  from app.abuse_reports where report_id = r.id and status = 'open';

  -- En cas de doute, on masque d'abord et un humain tranche ensuite.
  if r.moderation = 'published' and (
       p_reason in ('identifying','personal_data','removal_request')
       or p_association is not null
       or v_distinct >= app.setting_int('abuse_auto_hide_threshold')) then
    update app.reports set moderation = 'pending',
      moderation_flags = (select array_agg(distinct f order by f) from unnest(moderation_flags || array['abuse']) f)
    where id = r.id;
    v_hidden := true;
  end if;
  return jsonb_build_object('status', 'received', 'hidden', v_hidden);
end $$;

-- ---------------------------------------------------------------------------
-- Notifications Web Push
-- ---------------------------------------------------------------------------
create or replace function app.push_subscribe(p_endpoint text, p_p256dh text, p_auth text,
  p_lat double precision, p_lng double precision, p_radius integer, p_lang text, p_rate_key text)
returns jsonb
language plpgsql volatile set search_path = pg_catalog as $$
declare
  v_cell record;
begin
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then
    raise exception 'push_endpoint_invalid';
  end if;
  if p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{40,200}={0,2}$' or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{8,100}={0,2}$' then
    raise exception 'bad_request';
  end if;
  if p_radius not in (5, 10, 20) then raise exception 'bad_request'; end if;
  if p_lang not in ('fr','en','ar','es','uk','ro') then p_lang := 'fr'; end if;
  if not app.in_france(p_lat, p_lng) then raise exception 'out_of_area'; end if;
  perform app.hit_rate(p_rate_key, 'push');
  select * into v_cell from app.snap(p_lat, p_lng, 1000);
  insert into app.push_subscriptions (endpoint, p256dh, auth, cell_lat, cell_lng, radius_km, lang)
  values (p_endpoint, p_p256dh, p_auth, v_cell.lat, v_cell.lng, p_radius, p_lang)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth,
    cell_lat = excluded.cell_lat, cell_lng = excluded.cell_lng, radius_km = excluded.radius_km,
    lang = excluded.lang, last_seen_at = now(), failures = 0;
  return jsonb_build_object('ok', true, 'radius_km', p_radius);
end $$;

create or replace function app.push_unsubscribe(p_endpoint text) returns jsonb
language sql volatile set search_path = pg_catalog as $$
  with d as (delete from app.push_subscriptions where endpoint = p_endpoint returning 1)
  select jsonb_build_object('ok', true, 'deleted', (select count(*) from d))
$$;

-- Prépare un lot de notifications : pour chaque abonné concerné, la liste agrégée
-- des catégories et des communes (jamais de position individuelle).
create or replace function app.push_batch(p_limit integer default 500) returns table (
  subscription_id uuid, endpoint text, p256dh text, auth text, lang text,
  categories text[], cities text[], count integer, center_lat double precision, center_lng double precision)
language plpgsql volatile set search_path = pg_catalog as $$
declare
  v_queue bigint[];
begin
  select array_agg(id) into v_queue from (
    select q.id from app.push_queue q where q.processed_at is null order by q.id limit 200 for update skip locked) s;
  if v_queue is null then return; end if;
  update app.push_queue set processed_at = now() where id = any(v_queue);

  return query
  with items as (
    select r.id, r.cell_lat, r.cell_lng, r.city_name, n.category
    from app.push_queue q join app.reports r on r.id = q.report_id
    join app.needs n on n.report_id = r.id
    where q.id = any(v_queue) and r.moderation = 'published' and n.status <> 'expired' and n.expires_at > now()
  ), matches as (
    select s.id as sid, i.*
    from app.push_subscriptions s join items i
      on app.distance_km(s.cell_lat, s.cell_lng, i.cell_lat, i.cell_lng) <= s.radius_km
    where s.failures < 5 and (s.last_notified_at is null
      or s.last_notified_at < now() - make_interval(mins => app.setting_int('push_min_interval_minutes')))
  ), agg as (
    select m.sid, array_agg(distinct m.category order by m.category) as cats,
      array_remove(array_agg(distinct m.city_name), null) as cities,
      count(distinct m.id)::integer as cnt,
      avg(m.cell_lat) as clat, avg(m.cell_lng) as clng
    from matches m group by m.sid limit p_limit
  ), upd as (
    update app.push_subscriptions s set last_notified_at = now()
    from agg where s.id = agg.sid returning s.id
  )
  select s.id, s.endpoint, s.p256dh, s.auth, s.lang, a.cats, a.cities[1:3], a.cnt,
         round(a.clat::numeric, 2)::double precision, round(a.clng::numeric, 2)::double precision
  from agg a join app.push_subscriptions s on s.id = a.sid
  where s.id in (select id from upd);
end $$;

create or replace function app.push_result(p_subscription uuid, p_ok boolean, p_gone boolean) returns void
language plpgsql volatile set search_path = pg_catalog as $$
begin
  if p_gone then
    delete from app.push_subscriptions where id = p_subscription;
  elsif p_ok then
    update app.push_subscriptions set failures = 0 where id = p_subscription;
    perform app.count_usage('push_sent');
  else
    update app.push_subscriptions set failures = failures + 1 where id = p_subscription;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Maintenance périodique (pg_cron toutes les 10 minutes)
-- ---------------------------------------------------------------------------
create or replace function app.run_maintenance() returns jsonb
language plpgsql volatile set search_path = pg_catalog as $$
declare
  v_needs integer;
  v_intents integer;
  v_contacts integer;
  v_content integer;
  v_general integer;
  v_need uuid;
begin
  -- 1. Besoins expirés
  update app.needs set status = 'expired' where status <> 'expired' and expires_at <= now();
  get diagnostics v_needs = row_count;

  -- 2. Promesses d'aide non confirmées : expirent et libèrent le besoin
  v_intents := 0;
  for v_need in
    update app.help_intents set status = 'expired'
    where status = 'declared' and expires_at <= now() returning need_id
  loop
    v_intents := v_intents + 1;
    perform app.release_need(v_need);
  end loop;

  -- 3. Téléphones : supprimés dès qu'aucun besoin du signalement n'est actif
  delete from app.report_contacts c where not exists (
    select 1 from app.needs n where n.report_id = c.report_id and n.status <> 'expired');
  get diagnostics v_contacts = row_count;

  -- 4. Commentaires et photos : effacés après la période de rétention
  insert into app.storage_deletions (path)
  select r.photo_path from app.reports r
  where r.photo_path is not null and (r.photo_status in ('rejected') or not exists (
      select 1 from app.needs n where n.report_id = r.id
        and n.expires_at > now() - make_interval(days => app.setting_int('retention_content_days'))))
  on conflict do nothing;
  update app.reports r set comment = null, photo_path = null,
    photo_status = case when photo_status = 'none' then 'none' else 'deleted' end
  where (r.comment is not null or r.photo_path is not null) and not exists (
    select 1 from app.needs n where n.report_id = r.id
      and n.expires_at > now() - make_interval(days => app.setting_int('retention_content_days')));
  get diagnostics v_content = row_count;
  update app.reports set photo_path = null, photo_status = 'deleted'
  where photo_status = 'rejected' and photo_path is not null;

  -- 5. Généralisation : localisation ramenée à ~10 km, jetons et empreintes effacés
  update app.reports r set
    cell_lat = round(cell_lat::numeric, 1)::double precision,
    cell_lng = round(cell_lng::numeric, 1)::double precision,
    precision_m = 10000, manage_token_hash = null, ip_hash = null, generalized = true
  where not r.generalized and not exists (
    select 1 from app.needs n where n.report_id = r.id
      and n.expires_at > now() - make_interval(days => app.setting_int('retention_location_days')));
  get diagnostics v_general = row_count;
  update app.help_intents h set token_hash = null
  where h.token_hash is not null and h.created_at < now() - interval '30 days';

  -- 6. Anti-abus et journaux
  delete from app.rate_limits where bucket_start < now() - interval '48 hours';
  update app.abuse_reports set ip_hash = null where ip_hash is not null and created_at < now() - interval '48 hours';
  update app.reports set ip_hash = null where ip_hash is not null and created_at < now() - interval '48 hours';
  delete from app.abuse_reports where status <> 'open' and resolved_at < now() - interval '365 days';
  delete from app.push_queue where processed_at < now() - interval '7 days';
  delete from app.push_subscriptions where last_seen_at < now() - interval '180 days' or failures >= 5;
  delete from app.usage_counters where day < current_date - 400;
  delete from app.audit_log where at < now() - interval '366 days';

  return jsonb_build_object('expired_needs', v_needs, 'expired_intents', v_intents,
    'deleted_contacts', v_contacts, 'purged_content', v_content, 'generalized', v_general);
end $$;

create or replace function app.pending_storage_deletions(p_limit integer default 100) returns setof text
language sql stable set search_path = pg_catalog as $$
  select path from app.storage_deletions where done_at is null order by created_at limit p_limit
$$;

create or replace function app.storage_deleted(p_paths text[]) returns void
language sql volatile set search_path = pg_catalog as $$
  update app.storage_deletions set done_at = now() where path = any(p_paths)
$$;
