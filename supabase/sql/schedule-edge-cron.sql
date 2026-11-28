-- À EXÉCUTER UNE FOIS dans l'éditeur SQL Supabase, APRÈS le déploiement de la
-- fonction Edge « cron » (voir docs/DEPLOIEMENT.md, étape 6).
-- Remplacez les deux valeurs entre chevrons. Les secrets sont stockés dans
-- Supabase Vault (chiffrés), jamais en clair dans la définition de la tâche.

create extension if not exists pg_net;

select vault.create_secret('https://<VOTRE-PROJET>.supabase.co/functions/v1/cron', 'adp_cron_url');
select vault.create_secret('<MÊME VALEUR QUE LE SECRET CRON_SECRET>', 'adp_cron_secret');

-- Toutes les 5 minutes : notifications, effacement des photos, maintenance.
select cron.unschedule(jobid) from cron.job where jobname = 'adp-edge-cron';
select cron.schedule(
  'adp-edge-cron',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'adp_cron_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'adp_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000)
  $$
);

-- Vérification : select * from cron.job; select * from cron.job_run_details order by start_time desc limit 10;
