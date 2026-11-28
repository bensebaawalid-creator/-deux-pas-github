-- FICHIER GÉNÉRÉ par scripts/gen-moderation-sql.mjs — ne pas modifier à la main.
-- Source : supabase/functions/_shared/moderation-rules.ts

create table if not exists app.moderation_rules (
  id       serial primary key,
  flag     text not null,
  severity text not null check (severity in ('block','review')),
  pattern  text not null
);
alter table app.moderation_rules enable row level security;
revoke all on app.moderation_rules from public;

delete from app.moderation_rules;
insert into app.moderation_rules (flag, severity, pattern) values
  ($r$phone$r$, $r$block$r$, $r$[0-9](?:[ .\-/]?[0-9]){8,}$r$),
  ($r$email$r$, $r$block$r$, $r$[a-z0-9._%+\-]+ ?(?:@|\(at\)|\[at\]) ?[a-z0-9\-]+(?:\.[a-z0-9\-]+)*\.[a-z]{2,}$r$),
  ($r$url$r$, $r$block$r$, $r$(?:https?:|www\.|(?:^|[^a-z0-9@.])[a-z0-9\-]{2,}\.(?:fr|com|net|org|io|eu|be|info|me|ly|gl|co)(?:$|[^a-z0-9]))$r$),
  ($r$url$r$, $r$block$r$, $r$(?:^|[ (])@[a-z0-9_.]{3,}$r$),
  ($r$address$r$, $r$review$r$, $r$(?:^|[^a-z0-9])[0-9]{1,4} ?(?:bis|ter)?,? ?(?:rue|avenue|av|bd|boulevard|allee|impasse|chemin|place|quai|cours|route|square|passage|villa|residence|chaussee|street|road|calle|strada)(?:$|[^a-z])$r$),
  ($r$address$r$, $r$review$r$, $r$(?:^|[^a-z0-9])(?:appartement|appart|appt|etage|digicode|code porte|batiment|interphone|domicile|chez lui|chez elle|apartment|floor|piso|apartamento|apartament)(?:$|[^a-z])$r$),
  ($r$name$r$, $r$review$r$, $r$(?:^|[^a-z0-9])(?:s'appel+e|s appel+e|m'appel+e|m appel+e|prenom|nom de famille|nomme|nommee|monsieur|madame|mademoiselle|mme|mlle|mr|his name|her name|name is|named|se llama|llamado|llamada|se numeste|numele|il nome|звати|звуть|ім'я|اسمه|اسمها|اسمي)(?:$|[^a-z])$r$),
  ($r$medical$r$, $r$review$r$, $r$(?:^|[^a-z0-9])(?:diabet|vih|sida|hiv|seropositi|cancer|hepatit|tubercul|schizophren|bipolai|psychiatr|psychos|depressi|epilep|enceinte|grossesse|pregnan|embarazad|insarcinat|handicap|hospitalis|hospitaliz|hopital|hospital|medicament|medication|traitement|insulin|alcooli|toxicoman|overdose|maladie|malade|sick|disease|enferm|boala|bolnav|blesse|injur|wound|herida|ranit|хвор|вагітн|ліки|поранен|مريض|مرض|دواء|حامل)$r$),
  ($r$forbidden$r$, $r$review$r$, $r$(?:^|[^a-z0-9])(?:connard|connasse|salope|salaud|pute|putain|encule|nique|ntm|fdp|batard|pd|tapette|negre|bougnoul|youpin|bicot|clodo|fuck|fucking|bitch|asshole|nigger|nigga|faggot|retard|cunt|whore|puta|cabron|mierda|pula|muie|curva|сука|блядь|хуй|kill|tuer|crever|viol|sexe|sex|porno|drogue|cocaine|crack|cannabis|shit)(?:$|[^a-z])$r$);

create or replace function app.normalize_text(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $fn$
  select regexp_replace(
    translate(lower(coalesce(t, '')), $r$àâäáãåāăÀÂÄÁÃÅĂçćčÇéèêëēęÉÈÊËíìîïīÍÎÏñńÑóòôöõøōÓÔÖúùûüūÚÙÛÜýÿžźżśšșşȘŞțţȚŢłœŒæÆ’‘`ʼ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹$r$, $r$aaaaaaaaaaaaaaacccceeeeeeeeeeiiiiiiiinnnoooooooooouuuuuuuuuyyzzzssssssttttlooaa''''01234567890123456789$r$),
    '\s+', ' ', 'g')
$fn$;

-- Renvoie les motifs détectés (triés, sans doublon).
create or replace function app.text_flags(t text) returns text[]
language sql stable set search_path = pg_catalog as $fn$
  select coalesce(array_agg(distinct r.flag order by r.flag), '{}')
  from app.moderation_rules r
  where length(trim(coalesce(t, ''))) > 0
    and app.normalize_text(t) ~ r.pattern
$fn$;

create or replace function app.text_blocked(t text) returns boolean
language sql stable set search_path = pg_catalog as $fn$
  select exists (
    select 1 from app.moderation_rules r
    where r.severity = 'block' and length(trim(coalesce(t, ''))) > 0
      and app.normalize_text(t) ~ r.pattern)
$fn$;
