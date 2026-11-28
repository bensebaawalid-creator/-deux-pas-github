// Envoi Web Push : chiffrement (aes128gcm) et signature VAPID par la bibliothèque
// web-push, transport par fetch (compatible Deno). Seuls les hôtes push connus
// sont contactés (protection SSRF).
import type { PushSender, PushTarget } from "./cron-handler.ts";
import { isAllowedPushEndpoint } from "./domain.ts";

export interface WebPushLib {
  generateRequestDetails(
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: Record<string, unknown>,
  ): { method: string; headers: Record<string, string | number>; body: Uint8Array | null; endpoint: string };
}

export interface Vapid {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function createWebPushSender(lib: WebPushLib, fetchImpl: typeof fetch, vapid: Vapid): PushSender {
  return async (t: PushTarget, payload: string) => {
    if (!isAllowedPushEndpoint(t.endpoint)) return 410;
    const d = lib.generateRequestDetails(
      { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
      payload,
      { vapidDetails: vapid, TTL: 6 * 3600, urgency: "normal", contentEncoding: "aes128gcm" },
    );
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.headers)) headers[k] = String(v);
    const res = await fetchImpl(d.endpoint, {
      method: d.method,
      headers,
      body: (d.body ?? undefined) as unknown as BodyInit | undefined,
      signal: AbortSignal.timeout(8000),
    });
    return res.status;
  };
}
