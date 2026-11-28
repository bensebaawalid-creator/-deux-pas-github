// Point d'entrée Supabase Edge (Deno) de la fonction « api ».
import postgres from "npm:postgres@3.4.9";
import { createApiHandler } from "../_shared/api-handler.ts";
import { createPostgresDb } from "../_shared/postgres-db.ts";
import { createSupabaseStorage } from "../_shared/supabase-storage.ts";

const env = (k: string, required = true): string => {
  const v = Deno.env.get(k) ?? "";
  if (required && !v) throw new Error(`Variable d'environnement manquante : ${k}`);
  return v;
};

const sql = postgres(env("SUPABASE_DB_URL"), { prepare: false, max: 3, idle_timeout: 20 });

const handler = createApiHandler({
  db: createPostgresDb(sql),
  storage: createSupabaseStorage(fetch, env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY")),
  fetch,
  env: {
    turnstileSecret: env("TURNSTILE_SECRET_KEY"),
    ipHashSecret: env("IP_HASH_SECRET"),
    allowedOrigins: env("ALLOWED_ORIGINS").split(",").map((s) => s.trim()).filter(Boolean),
    reverseGeocodeUrl: env("REVERSE_GEOCODE_URL", false) || "https://data.geopf.fr/geocodage/reverse",
  },
  log: (msg, extra) => console.error(msg, extra ?? ""),
});

Deno.serve(handler);
