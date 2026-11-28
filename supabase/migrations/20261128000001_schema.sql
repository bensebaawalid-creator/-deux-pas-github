-- À Deux Pas — schéma principal
-- Principe : toutes les tables vivent dans le schéma privé « app », jamais exposé
-- par l'API de données Supabase. Le public n'accède qu'à des fonctions RPC
-- explicitement autorisées (voir 20261128000004_public_api.sql).
-- Aucune coordonnée exacte n'est jamais stockée : les positions sont arrondies
-- à une maille (cellule) dès leur réception.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
revoke all on schema app from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema app from anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Configuration
-- ---------------------------------------------------------------------------
create table app.categories (
  code        text primary key check (code ~ '^[a-z_]{2,20}$'),
  ttl_hours   integer not null check (ttl_hours between 1 and 2160),
  enabled     boolean not null default true,
  sort        integer not null default 0,
  updated_at  timestamptz not null default now()
);

insert into app.categories (code, ttl_hours, sort) values
  ('meal',      12,  1),
  ('water',     12,  2),
  ('clothes',  168,  3),
  ('shoes',    168,  4),
  ('blankets', 168,  5),
  ('hygiene',   72,  6),
  ('other',     72,  7);

create table app.settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

insert into app.settings (key, value) values
  -- 'production' interdit le chargement des données de démonstration.
  ('environment',              '"production"'),
  -- Durée de vie d'une promesse d'aide non confirmée (heures).
  ('help_intent_ttl_hours',    '3'),
  -- Taille de maille publique (mètres). Alerte sans accord : maille large.
  ('cell_m_consented',         '500'),
  ('cell_m_anonymous',         '1500'),
  -- Nombre de signalements d'abus distincts masquant automatiquement un besoin.
  ('abuse_auto_hide_threshold','2'),
  -- Rétention (jours) après expiration : commentaires et photos, puis généralisation.
  ('retention_content_days',   '7'),
  ('retention_location_days',  '30'),
  ('push_min_interval_minutes','20'),
  ('rate_limits', '{
     "report":    {"hour": 6,  "day": 20},
     "help":      {"hour": 20, "day": 60},
     "help_action":{"hour": 60, "day": 200},
     "reconfirm": {"hour": 30, "day": 100},
     "abuse":     {"hour": 10, "day": 30},
     "push":      {"hour": 10, "day": 20},
     "assoc":     {"hour": 120,"day": 600}
   }'),
  -- Quotas gratuits indicatifs (à ajuster selon les offres en vigueur).
  ('quotas', '{
     "db_bytes": 524288000,
     "storage_bytes": 1073741824,
     "edge_invocations_month": 500000,
     "auth_mau": 50000,
     "egress_bytes_month": 5368709120
   }');

-- ---------------------------------------------------------------------------
-- Associations et équipe de modération
-- ---------------------------------------------------------------------------
create table app.associations (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique,
  name          text not null check (char_length(name) between 2 and 120),
  rna           text check (rna is null or rna ~ '^(W[0-9A-Z]{9}|[0-9]{9}|[0-9]{14})$'),
  city          text check (city is null or char_length(city) <= 80),
  contact_email text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' and char_length(contact_email) <= 200),
  website       text check (website is null or (website ~* '^https://' and char_length(website) <= 200)),
  status        text not null default 'pending' check (status in ('pending','verified','rejected','suspended')),
  created_at    timestamptz not null default now(),
  verified_at   timestamptz,
  verified_by   uuid
);

create table app.staff (
  user_id     uuid primary key,
  role        text not null check (role in ('moderator','admin')),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Signalements et besoins
-- ---------------------------------------------------------------------------
create table app.reports (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  -- citizen : particulier ; beneficiary : la personne elle-même ; association
  source             text not null check (source in ('citizen','beneficiary','association')),
  -- accord explicite de la personne concernée
  consent            boolean not null default false,
  association_id     uuid references app.associations(id) on delete set null,
  -- centre de maille (jamais la position exacte)
  cell_lat           double precision not null check (cell_lat between -90 and 90),
  cell_lng           double precision not null check (cell_lng between -180 and 180),
  precision_m        integer not null check (precision_m between 200 and 20000),
  city_name          text check (city_name is null or char_length(city_name) <= 80),
  city_code          text check (city_code is null or city_code ~ '^[0-9][0-9AB][0-9]{3}$'),
  beneficiaries      integer check (beneficiaries is null or beneficiaries between 1 and 50),
  comment            text check (comment is null or char_length(comment) <= 280),
  moderation         text not null default 'published' check (moderation in ('published','pending','rejected','removed')),
  moderation_flags   text[] not null default '{}',
  needs_verification boolean not null default false,
  verified_at        timestamptz,
  verified_by_association uuid references app.associations(id) on delete set null,
  photo_path         text,
  photo_status       text not null default 'none' check (photo_status in ('none','pending','approved','rejected','deleted')),
  manage_token_hash  bytea unique,
  ip_hash            text,
  is_demo            boolean not null default false,
  generalized        boolean not null default false
);
create index reports_cell_idx on app.reports (cell_lat, cell_lng);
create index reports_moderation_idx on app.reports (moderation) where moderation <> 'published';

create table app.report_contacts (
  report_id   uuid primary key references app.reports(id) on delete cascade,
  phone       text not null check (char_length(phone) <= 30),
  consent_at  timestamptz not null default now()
);

create table app.needs (
  id                 uuid primary key default gen_random_uuid(),
  report_id          uuid not null references app.reports(id) on delete cascade,
  category           text not null references app.categories(code),
  status             text not null default 'active' check (status in ('active','planned','delivered','expired')),
  created_at         timestamptz not null default now(),
  last_confirmed_at  timestamptz not null default now(),
  confirmations      integer not null default 1,
  confirmed_by_association_at timestamptz,
  expires_at         timestamptz not null,
  delivered_qty      integer not null default 0,
  unique (report_id, category)
);
create index needs_live_idx on app.needs (expires_at) where status <> 'expired';
create index needs_category_idx on app.needs (category, status);

create table app.help_intents (
  id            uuid primary key default gen_random_uuid(),
  need_id       uuid not null references app.needs(id) on delete cascade,
  quantity      integer not null check (quantity between 1 and 50),
  -- declared : aide prévue ; delivered : aide déclarée apportée
  status        text not null check (status in ('declared','delivered','cancelled','expired')),
  spontaneous   boolean not null default false,
  -- confirmée par un tiers (auteur du signalement ou association vérifiée)
  corroborated  boolean not null default false,
  corroborated_by text check (corroborated_by is null or corroborated_by in ('reporter','association')),
  token_hash    bytea unique,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz,
  delivered_at  timestamptz
);
create index help_intents_need_idx on app.help_intents (need_id, status);

create table app.abuse_reports (
  id             uuid primary key default gen_random_uuid(),
  report_id      uuid not null references app.reports(id) on delete cascade,
  reason         text not null check (reason in ('identifying','personal_data','removal_request','obsolete','abusive','other')),
  details        text check (details is null or char_length(details) <= 500),
  ip_hash        text,
  association_id uuid references app.associations(id) on delete set null,
  status         text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at     timestamptz not null default now(),
  resolved_at    timestamptz,
  resolved_by    uuid
);
create index abuse_open_idx on app.abuse_reports (status, created_at);

-- ---------------------------------------------------------------------------
-- Notifications Web Push
-- ---------------------------------------------------------------------------
create table app.push_subscriptions (
  id               uuid primary key default gen_random_uuid(),
  endpoint         text not null unique check (char_length(endpoint) <= 1000),
  p256dh           text not null check (char_length(p256dh) <= 200),
  auth             text not null check (char_length(auth) <= 100),
  -- centre de zone arrondi (~1 km), jamais la position de l'utilisateur
  cell_lat         double precision not null,
  cell_lng         double precision not null,
  radius_km        integer not null check (radius_km in (5,10,20)),
  lang             text not null default 'fr' check (lang in ('fr','en','ar','es','uk','ro')),
  created_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  last_notified_at timestamptz,
  failures         integer not null default 0
);

create table app.push_queue (
  id           bigserial primary key,
  report_id    uuid not null references app.reports(id) on delete cascade,
  created_at   timestamptz not null default now(),
  processed_at timestamptz
);
create index push_queue_pending_idx on app.push_queue (created_at) where processed_at is null;

-- ---------------------------------------------------------------------------
-- Anti-abus, quotas, journal
-- ---------------------------------------------------------------------------
create table app.rate_limits (
  key          text not null,
  action       text not null,
  bucket_start timestamptz not null,
  count        integer not null default 0,
  primary key (key, action, bucket_start)
);

create table app.usage_counters (
  day     date not null,
  metric  text not null,
  value   bigint not null default 0,
  primary key (day, metric)
);

create table app.storage_deletions (
  path        text primary key,
  created_at  timestamptz not null default now(),
  done_at     timestamptz
);

create table app.audit_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  actor       uuid,
  actor_role  text not null,
  action      text not null,
  target_type text,
  target_id   text,
  details     jsonb not null default '{}'
);
create index audit_log_at_idx on app.audit_log (at desc);

-- Journal inaltérable : aucune modification, suppression uniquement après 1 an.
create function app.audit_log_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'audit_log_immutable';
  end if;
  if tg_op = 'DELETE' and old.at > now() - interval '365 days' then
    raise exception 'audit_log_immutable';
  end if;
  return old;
end $$;
create trigger audit_log_guard before update or delete on app.audit_log
  for each row execute function app.audit_log_guard();

-- Défense en profondeur : RLS activée partout, aucune politique => aucun accès
-- direct pour anon/authenticated même si le schéma venait à être exposé.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t.tablename);
    execute format('revoke all on app.%I from public', t.tablename);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on app.%I from anon, authenticated', t.tablename);
    end if;
  end loop;
end $$;
