-- À Deux Pas — API exposée (schéma public) : lecture publique, associations, administration.
-- Toutes les fonctions sont SECURITY DEFINER avec un search_path figé ; les droits
-- d'exécution sont accordés explicitement en fin de fichier (rien par défaut).

-- ---------------------------------------------------------------------------
-- Identité et rôles
-- ---------------------------------------------------------------------------
create or replace function app.jwt_aal() returns text
language sql stable set search_path = pg_catalog as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1')
$$;

-- Rôle d'équipe effectif : exige une authentification à deux facteurs (aal2).
create or replace function app.staff_role() returns text
language sql stable set search_path = pg_catalog as $$
  select s.role from app.staff s
  where s.user_id = auth.uid() and app.jwt_aal() = 'aal2'
$$;

create or replace function app.require_staff(p_min text) returns uuid
language plpgsql stable set search_path = pg_catalog as $$
declare v_role text := app.staff_role();
begin
  if auth.uid() is null or v_role is null then raise exception 'forbidden'; end if;
  if p_min = 'admin' and v_role <> 'admin' then raise exception 'forbidden'; end if;
  return auth.uid();
end $$;

create or replace function app.verified_association() returns app.associations
language plpgsql stable set search_path = pg_catalog as $$
declare a app.associations;
begin
  select * into a from app.associations where user_id = auth.uid() and status = 'verified';
  if auth.uid() is null or not found then raise exception 'forbidden'; end if;
  return a;
end $$;

-- ---------------------------------------------------------------------------
-- Lecture publique (anonyme)
-- ---------------------------------------------------------------------------
create or replace function public.public_categories()
returns table (code text, ttl_hours integer, sort integer)
language sql stable security definer set search_path = pg_catalog as $$
  select c.code, c.ttl_hours, c.sort from app.categories c where c.enabled order by c.sort
$$;

create or replace function public.public_config() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'environment', app.setting('environment') #>> '{}',
    'help_intent_ttl_hours', app.setting_int('help_intent_ttl_hours'),
    'cell_m_consented', app.setting_int('cell_m_consented'),
    'cell_m_anonymous', app.setting_int('cell_m_anonymous'))
$$;

-- Besoins visibles autour d'un point. Ne renvoie que des données publiques :
-- centre de maille, rayon d'imprécision, commune, catégories et statuts.
create or replace function public.public_needs(
  p_lat double precision, p_lng double precision, p_radius_km double precision default 10,
  p_categories text[] default null, p_limit integer default 300)
returns table (
  need_id uuid, report_id uuid, category text, status text,
  cell_lat double precision, cell_lng double precision, precision_m integer,
  city_name text, beneficiaries integer, comment text, source text,
  association_name text, needs_verification boolean, verified boolean,
  created_at timestamptz, last_confirmed_at timestamptz, expires_at timestamptz,
  confirmations integer, confirmed_by_association_at timestamptz,
  planned_qty integer, delivered_qty integer, distance_km double precision, is_demo boolean)
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_radius double precision := least(greatest(coalesce(p_radius_km, 10), 0.5), 100);
  v_limit integer := least(greatest(coalesce(p_limit, 300), 1), 500);
  v_dlat double precision := v_radius / 111.0;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'bad_request';
  end if;
  return query
  select n.id, r.id, n.category, n.status,
    r.cell_lat, r.cell_lng, r.precision_m, r.city_name, r.beneficiaries, r.comment, r.source,
    case when a.status = 'verified' then a.name end,
    r.needs_verification, r.verified_at is not null,
    n.created_at, n.last_confirmed_at, n.expires_at, n.confirmations, n.confirmed_by_association_at,
    coalesce((select sum(h.quantity) from app.help_intents h
              where h.need_id = n.id and h.status = 'declared' and h.expires_at > now()), 0)::integer,
    n.delivered_qty,
    round(app.distance_km(p_lat, p_lng, r.cell_lat, r.cell_lng)::numeric, 2)::double precision,
    r.is_demo
  from app.needs n
  join app.reports r on r.id = n.report_id
  left join app.associations a on a.id = r.association_id
  where r.moderation = 'published' and n.status <> 'expired' and n.expires_at > now()
    and (p_categories is null or cardinality(p_categories) = 0 or n.category = any(p_categories))
    and r.cell_lat between p_lat - v_dlat - 0.2 and p_lat + v_dlat + 0.2
    and app.distance_km(p_lat, p_lng, r.cell_lat, r.cell_lng) <= v_radius + r.precision_m / 1000.0
  order by app.distance_km(p_lat, p_lng, r.cell_lat, r.cell_lng), n.last_confirmed_at desc
  limit v_limit;
end $$;

create or replace function public.public_report(p_report uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'report_id', r.id, 'cell_lat', r.cell_lat, 'cell_lng', r.cell_lng, 'precision_m', r.precision_m,
    'city_name', r.city_name, 'beneficiaries', r.beneficiaries, 'comment', r.comment,
    'source', r.source, 'association_name', case when a.status = 'verified' then a.name end,
    'needs_verification', r.needs_verification, 'verified', r.verified_at is not null,
    'created_at', r.created_at, 'is_demo', r.is_demo,
    'needs', coalesce((select jsonb_agg(jsonb_build_object(
        'need_id', n.id, 'category', n.category, 'status', n.status,
        'last_confirmed_at', n.last_confirmed_at, 'expires_at', n.expires_at,
        'confirmations', n.confirmations, 'confirmed_by_association_at', n.confirmed_by_association_at,
        'delivered_qty', n.delivered_qty,
        'planned_qty', coalesce((select sum(h.quantity) from app.help_intents h
            where h.need_id = n.id and h.status = 'declared' and h.expires_at > now()), 0))
        order by n.category)
      from app.needs n where n.report_id = r.id and n.status <> 'expired' and n.expires_at > now()), '[]'))
  from app.reports r left join app.associations a on a.id = r.association_id
  where r.id = p_report and r.moderation = 'published'
    and exists (select 1 from app.needs n where n.report_id = r.id and n.status <> 'expired' and n.expires_at > now())
$$;

-- Statistiques nationales agrégées et anonymes (hors données de démonstration).
create or replace function public.public_stats() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  with h as (
    select h.quantity, h.corroborated, n.category
    from app.help_intents h join app.needs n on n.id = h.need_id join app.reports r on r.id = n.report_id
    where h.status = 'delivered' and not r.is_demo
  ), live as (
    select n.id, r.city_code from app.needs n join app.reports r on r.id = n.report_id
    where r.moderation = 'published' and not r.is_demo and n.status <> 'expired' and n.expires_at > now()
  )
  select jsonb_build_object(
    'meals_declared', coalesce((select sum(quantity) from h where category = 'meal'), 0),
    'material_declared', coalesce((select sum(quantity) from h where category <> 'meal'), 0),
    'aids_confirmed', (select count(*) from h where corroborated),
    'active_cities', (select count(distinct city_code) from live where city_code is not null),
    'active_needs', (select count(*) from live),
    'since', (select min(created_at) from app.reports where not is_demo),
    'generated_at', now())
$$;

-- ---------------------------------------------------------------------------
-- Espace associations (compte Supabase Auth)
-- ---------------------------------------------------------------------------
create or replace function public.assoc_register(p_name text, p_rna text, p_city text, p_email text, p_website text)
returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  if exists (select 1 from app.associations where user_id = auth.uid()) then raise exception 'invalid_state'; end if;
  perform app.hit_rate('assoc:' || auth.uid()::text, 'assoc');
  begin
    insert into app.associations (user_id, name, rna, city, contact_email, website)
    values (auth.uid(), trim(p_name), nullif(upper(trim(coalesce(p_rna, ''))), ''),
            nullif(trim(coalesce(p_city, '')), ''), trim(p_email), nullif(trim(coalesce(p_website, '')), ''))
    returning id into v_id;
  exception when check_violation or not_null_violation then
    raise exception 'bad_request';
  end;
  perform app.audit(auth.uid(), 'association', 'association.register', 'association', v_id::text, '{}');
  return jsonb_build_object('id', v_id, 'status', 'pending');
end $$;

create or replace function public.assoc_me() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select to_jsonb(x) from (
    select a.id, a.name, a.rna, a.city, a.contact_email, a.website, a.status, a.created_at, a.verified_at
    from app.associations a where a.user_id = auth.uid()) x
$$;

create or replace function public.assoc_create_report(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare a app.associations := app.verified_association();
begin
  return app.create_report(p - 'is_demo', 'assoc:' || a.id::text, a.id);
end $$;

create or replace function public.assoc_confirm_need(p_need uuid) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare a app.associations := app.verified_association();
begin
  return app.reconfirm_need(p_need, 'assoc:' || a.id::text, a.id);
end $$;

create or replace function public.assoc_verify_report(p_report uuid) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare a app.associations := app.verified_association();
begin
  perform app.hit_rate('assoc:' || a.id::text, 'assoc');
  update app.reports set needs_verification = false, verified_at = now(), verified_by_association = a.id
  where id = p_report and moderation = 'published';
  if not found then raise exception 'not_found'; end if;
  update app.needs set confirmed_by_association_at = now(), last_confirmed_at = now(),
    expires_at = app.need_expiry(category, now())
  where report_id = p_report and status <> 'expired' and expires_at > now();
  perform app.audit(auth.uid(), 'association', 'report.verify', 'report', p_report::text,
                    jsonb_build_object('association_id', a.id));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.assoc_flag(p_report uuid, p_reason text, p_details text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare a app.associations := app.verified_association();
begin
  return app.abuse_report(p_report, p_reason, p_details, 'assoc:' || a.id::text, a.id);
end $$;

create or replace function public.assoc_corroborate(p_intent uuid) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare a app.associations := app.verified_association();
begin
  perform app.hit_rate('assoc:' || a.id::text, 'assoc');
  update app.help_intents set corroborated = true, corroborated_by = 'association'
  where id = p_intent and status = 'delivered';
  if not found then raise exception 'not_found'; end if;
  perform app.audit(auth.uid(), 'association', 'help.corroborate', 'help_intent', p_intent::text,
                    jsonb_build_object('association_id', a.id));
  return jsonb_build_object('ok', true);
end $$;

-- Alertes à vérifier et aides déclarées récentes autour d'un point.
create or replace function public.assoc_dashboard(p_lat double precision, p_lng double precision, p_radius_km double precision)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  a app.associations := app.verified_association();
  v_radius double precision := least(greatest(coalesce(p_radius_km, 10), 1), 100);
begin
  return jsonb_build_object(
    'to_verify', coalesce((select jsonb_agg(jsonb_build_object(
        'report_id', r.id, 'city_name', r.city_name, 'cell_lat', r.cell_lat, 'cell_lng', r.cell_lng,
        'precision_m', r.precision_m, 'created_at', r.created_at, 'comment', r.comment,
        'has_photo', r.photo_status = 'approved', 'has_contact', exists (select 1 from app.report_contacts c where c.report_id = r.id),
        'categories', (select array_agg(n.category order by n.category) from app.needs n
                       where n.report_id = r.id and n.status <> 'expired' and n.expires_at > now()))
        order by r.created_at desc)
      from app.reports r
      where r.moderation = 'published' and r.needs_verification
        and app.distance_km(p_lat, p_lng, r.cell_lat, r.cell_lng) <= v_radius
        and exists (select 1 from app.needs n where n.report_id = r.id and n.status <> 'expired' and n.expires_at > now())), '[]'),
    'recent_help', coalesce((select jsonb_agg(jsonb_build_object(
        'intent_id', h.id, 'need_id', n.id, 'category', n.category, 'quantity', h.quantity,
        'delivered_at', h.delivered_at, 'city_name', r.city_name, 'report_id', r.id))
      from app.help_intents h join app.needs n on n.id = h.need_id join app.reports r on r.id = n.report_id
      where h.status = 'delivered' and not h.corroborated and h.delivered_at > now() - interval '72 hours'
        and app.distance_km(p_lat, p_lng, r.cell_lat, r.cell_lng) <= v_radius), '[]'));
end $$;

-- Informations privées d'un signalement (téléphone consenti, photo validée).
-- Chaque consultation est journalisée.
create or replace function public.assoc_report_private(p_report uuid) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  a app.associations := app.verified_association();
  r app.reports;
  v_phone text;
begin
  perform app.hit_rate('assoc:' || a.id::text, 'assoc');
  select * into r from app.reports where id = p_report and moderation = 'published';
  if not found then raise exception 'not_found'; end if;
  select phone into v_phone from app.report_contacts where report_id = r.id;
  perform app.audit(auth.uid(), 'association', 'report.private_access', 'report', r.id::text,
                    jsonb_build_object('association_id', a.id, 'phone', v_phone is not null));
  return jsonb_build_object('phone', v_phone,
    'photo_path', case when r.photo_status = 'approved' then r.photo_path end);
end $$;

-- Utilisée par la politique de stockage des photos.
create or replace function public.can_view_photo(p_path text) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
  select auth.uid() is not null and exists (
    select 1 from app.reports r
    where r.photo_path = p_path and (
      app.staff_role() is not null
      or (r.photo_status = 'approved' and r.moderation = 'published'
          and exists (select 1 from app.associations a where a.user_id = auth.uid() and a.status = 'verified'))))
$$;

-- ---------------------------------------------------------------------------
-- Administration (rôles moderator / admin, double authentification exigée)
-- ---------------------------------------------------------------------------
create or replace function public.admin_whoami() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'is_staff', exists (select 1 from app.staff where user_id = auth.uid()),
    'role', (select role from app.staff where user_id = auth.uid()),
    'aal', app.jwt_aal(),
    'mfa_ok', app.staff_role() is not null)
$$;

create or replace function public.admin_queue(p_limit integer default 50) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform app.require_staff('moderator');
  return jsonb_build_object(
    'reports', coalesce((select jsonb_agg(x order by x.created_at) from (
      select r.id, r.created_at, r.source, r.consent, r.city_name, r.comment, r.moderation_flags,
        r.photo_status, r.photo_path, r.beneficiaries, r.is_demo,
        (select array_agg(n.category order by n.category) from app.needs n where n.report_id = r.id) as categories,
        (select count(*) from app.abuse_reports b where b.report_id = r.id and b.status = 'open') as open_abuse
      from app.reports r where r.moderation = 'pending'
      order by r.created_at limit least(coalesce(p_limit, 50), 200)) x), '[]'),
    'photos', coalesce((select jsonb_agg(x order by x.created_at) from (
      select r.id, r.created_at, r.photo_path, r.city_name from app.reports r
      where r.photo_status = 'pending' and r.photo_path is not null and r.moderation <> 'removed'
      order by r.created_at limit 100) x), '[]'));
end $$;

create or replace function public.admin_moderate(p_report uuid, p_action text, p_note text default null) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  v_uid uuid := app.require_staff('moderator');
  r app.reports;
begin
  select * into r from app.reports where id = p_report for update;
  if not found then raise exception 'not_found'; end if;
  if p_action = 'approve' then
    if r.moderation = 'removed' then raise exception 'invalid_state'; end if;
    update app.reports set moderation = 'published' where id = r.id;
    update app.abuse_reports set status = 'dismissed', resolved_at = now(), resolved_by = v_uid
    where report_id = r.id and status = 'open';
    if r.moderation = 'pending' and r.created_at > now() - interval '6 hours' and not r.is_demo
       and not ('abuse' = any(r.moderation_flags)) then
      insert into app.push_queue (report_id) values (r.id);
    end if;
  elsif p_action = 'reject' then
    perform app.remove_report(r.id);
    update app.reports set moderation = 'rejected' where id = r.id;
  elsif p_action = 'remove' then
    perform app.remove_report(r.id);
  else
    raise exception 'bad_request';
  end if;
  if p_action in ('reject','remove') then
    update app.abuse_reports set status = 'resolved', resolved_at = now(), resolved_by = v_uid
    where report_id = r.id and status = 'open';
  end if;
  perform app.audit(v_uid, app.staff_role(), 'report.' || p_action, 'report', r.id::text,
                    jsonb_build_object('note', left(coalesce(p_note, ''), 300), 'previous', r.moderation));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_photo(p_report uuid, p_action text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  v_uid uuid := app.require_staff('moderator');
  v_path text;
begin
  select photo_path into v_path from app.reports where id = p_report and photo_status = 'pending';
  if not found then raise exception 'not_found'; end if;
  if p_action = 'approve' then
    update app.reports set photo_status = 'approved' where id = p_report;
  elsif p_action = 'reject' then
    if v_path is not null then insert into app.storage_deletions (path) values (v_path) on conflict do nothing; end if;
    update app.reports set photo_status = 'rejected', photo_path = null where id = p_report;
  else
    raise exception 'bad_request';
  end if;
  perform app.audit(v_uid, app.staff_role(), 'photo.' || p_action, 'report', p_report::text, '{}');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_abuse(p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform app.require_staff('moderator');
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select b.id, b.report_id, b.reason, b.details, b.status, b.created_at,
      b.association_id is not null as from_association, r.moderation, r.city_name, r.comment
    from app.abuse_reports b join app.reports r on r.id = b.report_id
    where b.status = coalesce(p_status, 'open') order by b.created_at desc limit 200) x), '[]');
end $$;

create or replace function public.admin_abuse_resolve(p_id uuid, p_action text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  v_uid uuid := app.require_staff('moderator');
  v_report uuid;
begin
  if p_action not in ('dismiss','resolve') then raise exception 'bad_request'; end if;
  update app.abuse_reports set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
    resolved_at = now(), resolved_by = v_uid
  where id = p_id and status = 'open' returning report_id into v_report;
  if not found then raise exception 'not_found'; end if;
  perform app.audit(v_uid, app.staff_role(), 'abuse.' || p_action, 'abuse_report', p_id::text,
                    jsonb_build_object('report_id', v_report));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_report(p_report uuid) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  v_uid uuid := app.require_staff('moderator');
  v_role text := app.staff_role();
  v jsonb;
begin
  select jsonb_build_object(
    'report', to_jsonb(r) - 'manage_token_hash' - 'ip_hash',
    'needs', (select jsonb_agg(to_jsonb(n) order by n.category) from app.needs n where n.report_id = r.id),
    'abuse', (select jsonb_agg(to_jsonb(b) - 'ip_hash' order by b.created_at) from app.abuse_reports b where b.report_id = r.id),
    'has_contact', exists (select 1 from app.report_contacts c where c.report_id = r.id),
    'phone', case when v_role = 'admin' then (select phone from app.report_contacts c where c.report_id = r.id) end)
  into v from app.reports r where r.id = p_report;
  if v is null then raise exception 'not_found'; end if;
  perform app.audit(v_uid, v_role, 'report.view', 'report', p_report::text,
                    jsonb_build_object('phone_disclosed', v ->> 'phone' is not null));
  return v;
end $$;

create or replace function public.admin_associations(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform app.require_staff('admin');
  return coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from app.associations a
    where p_status is null or a.status = p_status), '[]');
end $$;

create or replace function public.admin_association_set(p_id uuid, p_status text, p_note text default null) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_uid uuid := app.require_staff('admin');
begin
  if p_status not in ('pending','verified','rejected','suspended') then raise exception 'bad_request'; end if;
  update app.associations set status = p_status,
    verified_at = case when p_status = 'verified' then now() else verified_at end,
    verified_by = case when p_status = 'verified' then v_uid else verified_by end
  where id = p_id;
  if not found then raise exception 'not_found'; end if;
  perform app.audit(v_uid, 'admin', 'association.' || p_status, 'association', p_id::text,
                    jsonb_build_object('note', left(coalesce(p_note, ''), 300)));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_config() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform app.require_staff('admin');
  return jsonb_build_object(
    'categories', (select jsonb_agg(to_jsonb(c) order by c.sort) from app.categories c),
    'settings', (select jsonb_object_agg(s.key, s.value) from app.settings s));
end $$;

create or replace function public.admin_set_category(p_code text, p_ttl_hours integer, p_enabled boolean) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare v_uid uuid := app.require_staff('admin');
begin
  if p_ttl_hours is null or p_ttl_hours < 1 or p_ttl_hours > 2160 then raise exception 'bad_request'; end if;
  update app.categories set ttl_hours = p_ttl_hours, enabled = coalesce(p_enabled, enabled), updated_at = now()
  where code = p_code;
  if not found then raise exception 'not_found'; end if;
  perform app.audit(v_uid, 'admin', 'config.category', 'category', p_code,
                    jsonb_build_object('ttl_hours', p_ttl_hours, 'enabled', p_enabled));
  return jsonb_build_object('ok', true);
end $$;

-- Seuls certains réglages sont modifiables, avec contrôle de type et de bornes.
create or replace function public.admin_set_setting(p_key text, p_value jsonb) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  v_uid uuid := app.require_staff('admin');
  v_int integer;
begin
  if p_key in ('help_intent_ttl_hours','cell_m_consented','cell_m_anonymous','abuse_auto_hide_threshold',
               'retention_content_days','retention_location_days','push_min_interval_minutes') then
    if jsonb_typeof(p_value) <> 'number' then raise exception 'bad_request'; end if;
    v_int := (p_value #>> '{}')::integer;
    if (p_key = 'help_intent_ttl_hours' and v_int not between 1 and 48)
      or (p_key = 'cell_m_consented' and v_int not between 300 and 5000)
      or (p_key = 'cell_m_anonymous' and v_int not between 1000 and 10000)
      or (p_key = 'abuse_auto_hide_threshold' and v_int not between 1 and 10)
      or (p_key = 'retention_content_days' and v_int not between 1 and 30)
      or (p_key = 'retention_location_days' and v_int not between 7 and 365)
      or (p_key = 'push_min_interval_minutes' and v_int not between 5 and 1440) then
      raise exception 'bad_request';
    end if;
    p_value := to_jsonb(v_int);
  elsif p_key in ('rate_limits','quotas') then
    if jsonb_typeof(p_value) <> 'object' then raise exception 'bad_request'; end if;
  else
    raise exception 'bad_request';
  end if;
  update app.settings set value = p_value, updated_at = now() where key = p_key;
  perform app.audit(v_uid, 'admin', 'config.setting', 'setting', p_key, jsonb_build_object('value', p_value));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform app.require_staff('moderator');
  return public.public_stats() || jsonb_build_object(
    'reports_total', (select count(*) from app.reports where not is_demo),
    'reports_pending', (select count(*) from app.reports where moderation = 'pending'),
    'abuse_open', (select count(*) from app.abuse_reports where status = 'open'),
    'associations', (select jsonb_object_agg(status, c) from (select status, count(*) c from app.associations group by status) s),
    'push_subscriptions', (select count(*) from app.push_subscriptions),
    'by_category', (select jsonb_object_agg(category, c) from (
        select n.category, count(*) c from app.needs n join app.reports r on r.id = n.report_id
        where r.moderation = 'published' and not r.is_demo and n.status <> 'expired' and n.expires_at > now()
        group by n.category) s),
    'last_30_days', (select jsonb_agg(jsonb_build_object('day', d, 'reports', c) order by d) from (
        select date_trunc('day', created_at)::date d, count(*) c from app.reports
        where created_at > now() - interval '30 days' and not is_demo group by 1) s));
end $$;

create or replace function public.admin_quotas() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare v_storage bigint := null;
begin
  perform app.require_staff('admin');
  if to_regclass('storage.objects') is not null then
    execute $q$select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects$q$ into v_storage;
  end if;
  return jsonb_build_object(
    'quotas', app.setting('quotas'),
    'db_bytes', pg_database_size(current_database()),
    'storage_bytes', v_storage,
    'usage_month', (select jsonb_object_agg(metric, v) from (
        select metric, sum(value) v from app.usage_counters
        where day >= date_trunc('month', now())::date group by metric) s),
    'usage_days', (select jsonb_agg(jsonb_build_object('day', day, 'metric', metric, 'value', value) order by day desc)
                   from app.usage_counters where day > current_date - 14),
    'rows', jsonb_build_object(
        'reports', (select count(*) from app.reports), 'needs', (select count(*) from app.needs),
        'help_intents', (select count(*) from app.help_intents),
        'push_subscriptions', (select count(*) from app.push_subscriptions),
        'audit_log', (select count(*) from app.audit_log)));
end $$;

create or replace function public.admin_audit(p_limit integer default 100, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform app.require_staff('admin');
  return coalesce((select jsonb_agg(to_jsonb(l) order by l.id desc) from (
    select * from app.audit_log where p_before is null or id < p_before
    order by id desc limit least(coalesce(p_limit, 100), 500)) l), '[]');
end $$;

create or replace function public.admin_staff() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  perform app.require_staff('admin');
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'role', s.role,
      'email', (select u.email from auth.users u where u.id = s.user_id), 'created_at', s.created_at))
    from app.staff s), '[]');
end $$;

-- p_role null : retire l'accès. On ne peut pas modifier son propre rôle.
create or replace function public.admin_staff_set(p_email text, p_role text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  v_uid uuid := app.require_staff('admin');
  v_target uuid;
begin
  select id into v_target from auth.users where lower(email) = lower(trim(p_email));
  if not found then raise exception 'not_found'; end if;
  if v_target = v_uid then raise exception 'invalid_state'; end if;
  if p_role is null then
    delete from app.staff where user_id = v_target;
  elsif p_role in ('moderator','admin') then
    insert into app.staff (user_id, role) values (v_target, p_role)
    on conflict (user_id) do update set role = excluded.role;
  else
    raise exception 'bad_request';
  end if;
  perform app.audit(v_uid, 'admin', 'staff.set', 'user', v_target::text, jsonb_build_object('role', p_role));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------
-- Droits : rien n'est accessible par défaut, tout est accordé explicitement.
-- ---------------------------------------------------------------------------
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema app revoke execute on functions from public;
revoke execute on all functions in schema app from public;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
           where s.nspname = 'public' and (p.proname like 'public\_%' or p.proname like 'assoc\_%'
             or p.proname like 'admin\_%' or p.proname = 'can_view_photo') loop
    execute format('revoke execute on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon, authenticated', f.sig);
    end if;
  end loop;
end $$;

grant usage on schema public to anon, authenticated;

grant execute on function public.public_categories() to anon, authenticated;
grant execute on function public.public_config() to anon, authenticated;
grant execute on function public.public_needs(double precision, double precision, double precision, text[], integer) to anon, authenticated;
grant execute on function public.public_report(uuid) to anon, authenticated;
grant execute on function public.public_stats() to anon, authenticated;

grant execute on function public.assoc_register(text, text, text, text, text) to authenticated;
grant execute on function public.assoc_me() to authenticated;
grant execute on function public.assoc_create_report(jsonb) to authenticated;
grant execute on function public.assoc_confirm_need(uuid) to authenticated;
grant execute on function public.assoc_verify_report(uuid) to authenticated;
grant execute on function public.assoc_flag(uuid, text, text) to authenticated;
grant execute on function public.assoc_corroborate(uuid) to authenticated;
grant execute on function public.assoc_dashboard(double precision, double precision, double precision) to authenticated;
grant execute on function public.assoc_report_private(uuid) to authenticated;
grant execute on function public.can_view_photo(text) to authenticated;

grant execute on function public.admin_whoami() to authenticated;
grant execute on function public.admin_queue(integer) to authenticated;
grant execute on function public.admin_moderate(uuid, text, text) to authenticated;
grant execute on function public.admin_photo(uuid, text) to authenticated;
grant execute on function public.admin_abuse(text) to authenticated;
grant execute on function public.admin_abuse_resolve(uuid, text) to authenticated;
grant execute on function public.admin_report(uuid) to authenticated;
grant execute on function public.admin_associations(text) to authenticated;
grant execute on function public.admin_association_set(uuid, text, text) to authenticated;
grant execute on function public.admin_config() to authenticated;
grant execute on function public.admin_set_category(text, integer, boolean) to authenticated;
grant execute on function public.admin_set_setting(text, jsonb) to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.admin_quotas() to authenticated;
grant execute on function public.admin_audit(integer, bigint) to authenticated;
grant execute on function public.admin_staff() to authenticated;
grant execute on function public.admin_staff_set(text, text) to authenticated;
