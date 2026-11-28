// Outils des tests d'intégration base de données (Postgres 16 local, voir scripts/local-db.sh).
import postgres from "postgres";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

let url: string | null = null;

export function dbUrl(): string {
  if (url) return url;
  url = process.env.ADP_TEST_DB_URL ?? execFileSync("bash", ["scripts/local-db.sh"], { encoding: "utf8" }).trim().split("\n").pop()!;
  return url;
}

export type Sql = postgres.Sql<Record<string, never>>;

export function connect(): Sql {
  return postgres(dbUrl(), { max: 4, onnotice: () => {}, prepare: false }) as unknown as Sql;
}

/** Vide les données (sans toucher à la configuration par défaut). */
export async function reset(sql: Sql) {
  await sql.unsafe(`
    truncate app.audit_log, app.abuse_reports, app.help_intents, app.needs, app.report_contacts,
      app.push_queue, app.reports, app.push_subscriptions, app.rate_limits, app.usage_counters,
      app.storage_deletions, app.associations, app.staff, auth.users cascade;
    update app.settings set value = '"production"' where key = 'environment';
    update app.settings set value = '3' where key = 'help_intent_ttl_hours';
    update app.settings set value = '2' where key = 'abuse_auto_hide_threshold';
    update app.categories set enabled = true;
    update app.categories set ttl_hours = case code when 'meal' then 12 when 'water' then 12
      when 'hygiene' then 72 when 'other' then 72 else 168 end;
  `);
}

let keyN = 0;
/** Clé de limitation unique (simule une IP différente). */
export function freshKey(): string {
  keyN++;
  return `ip:test${String(keyN).padStart(8, "0")}${Math.random().toString(16).slice(2, 10)}`;
}

export async function createReport(sql: Sql, p: Record<string, unknown>, key = freshKey()) {
  const [row] = await sql.unsafe(`select app.create_report($1::jsonb, $2) as r`, [p as any, key]);
  return row!.r as Record<string, any>;
}

export async function call<T = any>(sql: Sql, fn: string, ...args: unknown[]): Promise<T> {
  const ph = args.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await sql.unsafe(`select ${fn}(${ph}) as r`, args as any[]);
  return row!.r as T;
}

/**
 * Exécute une requête avec le rôle et le JWT simulés, exactement comme PostgREST :
 * set local role + request.jwt.claims. Tout est annulé à la fin sauf si commit = true.
 */
export async function as<T>(
  sql: Sql,
  role: "anon" | "authenticated",
  claims: Record<string, unknown> | null,
  query: string,
  params: unknown[] = [],
  commit = true,
): Promise<T[]> {
  return (await sql.begin(async (tx) => {
    await tx.unsafe(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? { role })]);
    await tx.unsafe(`set local role ${role}`);
    const rows = await tx.unsafe(query, params as any[]);
    if (!commit) throw new Rollback(rows);
    return rows;
  }).catch((e) => {
    if (e instanceof Rollback) return e.rows;
    throw e;
  })) as T[];
}

class Rollback {
  constructor(public rows: unknown) {}
}

export async function makeUser(sql: Sql, email = `${randomUUID()}@test.local`): Promise<string> {
  const id = randomUUID();
  await sql.unsafe(`insert into auth.users (id, email) values ($1, $2)`, [id, email]);
  return id;
}

export function jwt(sub: string, aal: "aal1" | "aal2" = "aal1") {
  return { sub, role: "authenticated", aal };
}

export async function expectError(p: Promise<unknown>, code: string) {
  let err: unknown = null;
  try {
    await p;
  } catch (e) {
    err = e;
  }
  expect(err, `attendu : erreur ${code}`).not.toBeNull();
  expect((err as Error).message).toBe(code);
}

export const PARIS = { lat: 48.8566, lng: 2.3522 };
export const LYON = { lat: 45.764, lng: 4.8357 };
