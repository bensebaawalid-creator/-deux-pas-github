// Point d'entrée Supabase Edge (Deno) de la fonction « cron ».
import postgres from "npm:postgres@3.4.9";
import webpush from "npm:web-push@3.6.7";
import { createCronHandler } from "../_shared/cron-handler.ts";
import { createPostgresDb } from "../_shared/postgres-db.ts";
import { createSupabaseStorage } from "../_shared/supabase-storage.ts";
import { createWebPushSender } from "../_shared/webpush-sender.ts";

const env = (k: string, required = true): string => {
  const v = Deno.env.get(k) ?? "";
  if (required && !v) throw new Error(`Variable d'environnement manquante : ${k}`);
  return v;
};

const sql = postgres(env("SUPABASE_DB_URL"), { prepare: false, max: 2, idle_timeout: 20 });
const vapidPublic = env("VAPID_PUBLIC_KEY", false);
const vapidPrivate = env("VAPID_PRIVATE_KEY", false);

const handler = createCronHandler({
  db: createPostgresDb(sql),
  storage: createSupabaseStorage(fetch, env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY")),
  cronSecret: env("CRON_SECRET"),
  sendPush: vapidPublic && vapidPrivate
    ? createWebPushSender(webpush, fetch, { publicKey: vapidPublic, privateKey: vapidPrivate, subject: env("VAPID_SUBJECT") })
    : null,
  log: (msg, extra) => console.error(msg, extra ?? ""),
});

Deno.serve(handler);
