-- DONNÉES DE DÉMONSTRATION — NE JAMAIS CHARGER EN PRODUCTION.
-- Toutes les lignes sont marquées is_demo = true : elles affichent un badge
-- « Démonstration » et sont exclues des statistiques publiques.
-- Le script refuse de s'exécuter si l'environnement est « production ».
do $$
declare
  v_env text := app.setting('environment') #>> '{}';
  p jsonb;
  i integer := 0;
begin
  if v_env is distinct from 'demo' then
    raise exception 'Refus : environment = %, données de démonstration interdites. '
      'Pour une base de démonstration : update app.settings set value = ''"demo"'' where key = ''environment'';', v_env;
  end if;
  for p in select * from jsonb_array_elements('[
    {"lat":48.8530,"lng":2.3690,"categories":["meal","water"],"beneficiaries":2,"city_name":"Paris 11e Arrondissement","city_code":"75111","comment":"Exemple de démonstration : près de la place, en fin de journée."},
    {"lat":48.8790,"lng":2.3560,"categories":["blankets"],"city_name":"Paris 10e Arrondissement","city_code":"75110","comment":"Exemple de démonstration."},
    {"lat":45.7600,"lng":4.8590,"categories":["hygiene","clothes"],"beneficiaries":3,"city_name":"Lyon 3e Arrondissement","city_code":"69383","comment":"Exemple de démonstration : vêtements chauds taille L."},
    {"lat":43.2960,"lng":5.3810,"categories":["meal"],"beneficiaries":1,"city_name":"Marseille","city_code":"13055","reporter":"beneficiary","comment":"Exemple de démonstration."},
    {"lat":44.8400,"lng":-0.5750,"categories":["shoes"],"city_name":"Bordeaux","city_code":"33063","comment":"Exemple de démonstration : pointure 43."},
    {"lat":50.6330,"lng":3.0600,"categories":["meal","blankets"],"beneficiaries":4,"city_name":"Lille","city_code":"59350","comment":"Exemple de démonstration."},
    {"lat":47.2180,"lng":-1.5530,"categories":["water","other"],"city_name":"Nantes","city_code":"44109","comment":"Exemple de démonstration : sac de couchage."},
    {"lat":43.6050,"lng":1.4440,"categories":["hygiene"],"city_name":"Toulouse","city_code":"31555","comment":"Exemple de démonstration."}
  ]'::jsonb) loop
    i := i + 1;
    perform app.create_report(p || '{"is_demo": true}', 'demo-seed-key-' || i);
  end loop;
  raise notice '% signalements de démonstration créés', i;
end $$;
