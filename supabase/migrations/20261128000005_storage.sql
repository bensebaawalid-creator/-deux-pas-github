-- À Deux Pas — stockage privé des photos de repères.
-- Les photos ne sont JAMAIS publiques : seules l'équipe de modération et les
-- associations vérifiées (photo validée) peuvent obtenir une URL signée temporaire.
-- Le dépôt se fait uniquement côté serveur (fonction Edge, clé service).
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema absent : migration ignorée (environnement de test)';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('report-photos', 'report-photos', false, 2097152, array['image/jpeg','image/webp','image/png'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

  execute 'drop policy if exists "adp photos read" on storage.objects';
  execute $p$create policy "adp photos read" on storage.objects for select to authenticated
    using (bucket_id = 'report-photos' and public.can_view_photo(name))$p$;
end $$;
