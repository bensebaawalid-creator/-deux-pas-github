// Génère la migration SQL des règles de modération à partir de la source TypeScript
// partagée. Usage : node scripts/gen-moderation-sql.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MODERATION_RULES, NORMALIZE_MAP } from "../supabase/functions/_shared/moderation-rules.ts";

const target = fileURLToPath(new URL("../supabase/migrations/20261128000002_moderation_rules.sql", import.meta.url));

export function buildSql() {
  const from = Object.keys(NORMALIZE_MAP).join("");
  const to = Object.values(NORMALIZE_MAP).join("");
  if ([...from].length !== [...to].length) throw new Error("normalize map must be 1:1");
  const dq = (s) => {
    if (s.includes("$r$")) throw new Error("pattern contains $r$");
    return "$r$" + s + "$r$";
  };
  const rows = MODERATION_RULES.map((r) => `  (${dq(r.flag)}, ${dq(r.severity)}, ${dq(r.pattern)})`).join(",\n");
  return `-- FICHIER GÉNÉRÉ par scripts/gen-moderation-sql.mjs — ne pas modifier à la main.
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
${rows};

create or replace function app.normalize_text(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $fn$
  select regexp_replace(
    translate(lower(coalesce(t, '')), ${dq(from)}, ${dq(to)}),
    '\\s+', ' ', 'g')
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
`;
}

const sql = buildSql();
if (process.argv.includes("--check")) {
  const current = readFileSync(target, "utf8");
  if (current !== sql) {
    console.error("La migration des règles de modération n'est pas à jour : lancez node scripts/gen-moderation-sql.mjs");
    process.exit(1);
  }
  console.log("Règles de modération SQL à jour.");
} else {
  writeFileSync(target, sql);
  console.log("Écrit :", target);
}
