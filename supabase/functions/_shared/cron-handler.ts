// Fonction Edge « cron » : appelée toutes les 5 minutes par pg_cron (pg_net)
// avec un secret partagé. Maintenance, effacement des photos, notifications.
import type { Db, Storage } from "./api-handler.ts";
import { json, timingSafeEqual } from "./http.ts";
import { buildPushPayload } from "./push-messages.ts";

export interface PushTarget {
  subscription_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: string;
  categories: string[];
  cities: string[];
  count: number;
  center_lat: number;
  center_lng: number;
}

/** Envoie une notification ; renvoie le code HTTP du service push. */
export type PushSender = (target: PushTarget, payload: string) => Promise<number>;

export interface CronDeps {
  db: Db;
  storage: Storage;
  cronSecret: string;
  sendPush: PushSender | null;
  log?: (msg: string, extra?: unknown) => void;
}

export function createCronHandler(deps: CronDeps) {
  const log = deps.log ?? (() => {});
  return async function handle(req: Request): Promise<Response> {
    if (req.method !== "POST") return json({ error: "not_found" }, 404);
    const auth = req.headers.get("authorization") ?? "";
    const given = auth.startsWith("Bearer ") ? auth.slice(7) : req.headers.get("x-cron-secret") ?? "";
    if (deps.cronSecret.length < 32 || !timingSafeEqual(given, deps.cronSecret)) {
      return json({ error: "forbidden" }, 403);
    }
    const summary: Record<string, unknown> = {};
    try {
      summary.maintenance = await deps.db.call("run_maintenance", []);

      const paths = (await deps.db.rows<{ pending_storage_deletions: string }>("pending_storage_deletions", [100]))
        .map((r) => r.pending_storage_deletions);
      if (paths.length > 0) {
        await deps.storage.remove(paths);
        await deps.db.call("storage_deleted", [paths]);
      }
      summary.photos_deleted = paths.length;

      let sent = 0;
      let failed = 0;
      if (deps.sendPush) {
        const targets = await deps.db.rows<PushTarget>("push_batch", [500]);
        for (const t of targets) {
          const payload = JSON.stringify(buildPushPayload(t));
          let status = 0;
          try {
            status = await deps.sendPush(t, payload);
          } catch (e) {
            log("push error", String(e));
          }
          const ok = status >= 200 && status < 300;
          const gone = status === 404 || status === 410;
          if (ok) sent++;
          else failed++;
          await deps.db.call("push_result", [t.subscription_id, ok, gone]);
        }
      }
      summary.push_sent = sent;
      summary.push_failed = failed;
      await deps.db.call("count_usage", ["edge_cron", 1]);
      return json(summary, 200);
    } catch (e) {
      log("cron error", String((e as Error)?.stack ?? e));
      return json({ error: "server_error", partial: summary }, 500);
    }
  };
}
