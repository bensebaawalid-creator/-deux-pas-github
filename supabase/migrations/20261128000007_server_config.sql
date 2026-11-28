-- Configuration serveur de repli pour la fonction Edge « api ».
-- Utilisée uniquement si la variable d'environnement correspondante (secret Supabase)
-- n'est pas définie. Table privée : jamais exposée, jamais renvoyée par l'administration.
-- La clé de hachage des IP est générée en base et n'est vue par personne.
create table if not exists app.server_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table app.server_config enable row level security;
revoke all on app.server_config from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.server_config from anon, authenticated';
  end if;
end $$;

insert into app.server_config (key, value) values
  ('IP_HASH_SECRET', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;
-- À compléter par l'administrateur (ou via les secrets Supabase, prioritaires) :
--   insert into app.server_config (key, value) values
--     ('TURNSTILE_SECRET_KEY', '<clé secrète Turnstile>'),
--     ('ALLOWED_ORIGINS', 'https://votre-domaine.fr')
--   on conflict (key) do update set value = excluded.value, updated_at = now();

create or replace function app.server_config_json() returns jsonb
language sql stable set search_path = pg_catalog as $$
  select coalesce(jsonb_object_agg(key, value), '{}') from app.server_config
$$;
revoke execute on function app.server_config_json() from public;
