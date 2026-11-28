-- À Deux Pas — tâches planifiées (pg_cron, inclus dans l'offre gratuite Supabase).
-- La maintenance (expirations, purges RGPD) tourne directement en base.
-- L'envoi des notifications et l'effacement des photos passent par la fonction
-- Edge « cron » : voir docs/DEPLOIEMENT.md (étape pg_net + Vault).
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron indisponible : planifiez app.run_maintenance() autrement';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'adp-maintenance';
  perform cron.schedule('adp-maintenance', '*/10 * * * *', 'select app.run_maintenance()');
end $$;
