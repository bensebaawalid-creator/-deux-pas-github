// Point d'entrée Supabase Edge (Deno) de la fonction « api ».
// Configuration : variables d'environnement (secrets Supabase) en priorité ;
// à défaut, table privée app.server_config (voir supabase/sql/server-config.sql).
import postgres from "npm:postgres@3.4.9";
import { createApiHandler } from "../_shared/api-handler.ts";
import { createPostgresDb } from "../_shared/postgres-db.ts";
import { createSupabaseStorage } from "../_shared/supabase-storage.ts";

const env = (k: string): string => Deno.env.get(k) ?? "";
const sql = postgres(env("SUPABASE_DB_URL"), { prepare: false, max: 3, idle_timeout: 20 });

async function loadConfig(): Promise<Record<string, string>> {
  const keys = ["TURNSTILE_SECRET_KEY", "IP_HASH_SECRET", "ALLOWED_ORIGINS", "REVERSE_GEOCODE_URL"];
  const cfg: Record<string, string> = {};
  for (const k of keys) cfg[k] = env(k);
  if (keys.slice(0, 3).some((k) => !cfg[k])) {
    const rows = await sql.unsafe("select app.server_config_json() as c");
    const db = (rows[0]?.c ?? {}) as Record<string, string>;
    for (const k of keys) if (!cfg[k] && db[k]) cfg[k] = db[k];
  }
  for (const k of keys.slice(0, 3)) if (!cfg[k]) throw new Error(`Configuration manquante : ${k}`);
  return cfg;
}

let handlerPromise: Promise<(req: Request) => Promise<Response>> | null = null;
function getHandler() {
  handlerPromise ??= loadConfig().then((cfg) =>
    createApiHandler({
      db: createPostgresDb(sql),
      storage: createSupabaseStorage(fetch, env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY")),
      fetch,
      env: {
        turnstileSecret: cfg.TURNSTILE_SECRET_KEY!,
        ipHashSecret: cfg.IP_HASH_SECRET!,
        allowedOrigins: cfg.ALLOWED_ORIGINS!.split(",").map((s) => s.trim()).filter(Boolean),
        reverseGeocodeUrl: cfg.REVERSE_GEOCODE_URL || "https://data.geopf.fr/geocodage/reverse",
      },
      log: (msg, extra) => console.error(msg, extra ?? ""),
    }),
  ).catch((e) => {
    handlerPromise = null;
    throw e;
  });
  return handlerPromise;
}

Deno.serve(async (req) => {
  try {
    return await (await getHandler())(req);
  } catch (e) {
    console.error("api init error", String(e));
    return new Response(JSON.stringify({ error: "server_error" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
