// Fonctions Edge « api » et « cron » exécutées dans Node contre la vraie base locale.
// Turnstile, géocodage, stockage et services push sont simulés (aucun appel externe).
import postgres from "postgres";
import webpush from "web-push";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApiHandler, type Storage } from "../../supabase/functions/_shared/api-handler.ts";
import { createCronHandler } from "../../supabase/functions/_shared/cron-handler.ts";
import { createPostgresDb } from "../../supabase/functions/_shared/postgres-db.ts";
import { createWebPushSender } from "../../supabase/functions/_shared/webpush-sender.ts";
import { connect, dbUrl, PARIS, reset } from "./helpers.ts";
import { jpegWithExif } from "../fixtures/images.ts";

const sql = connect();
const apiSql = postgres(dbUrl(), { max: 2, prepare: false, onnotice: () => {} });
afterAll(async () => {
  await sql.end();
  await apiSql.end();
});
beforeEach(() => reset(sql));

const ORIGIN = "https://adeuxpas.test";
const uploads: Array<{ path: string; bytes: Uint8Array; type: string }> = [];
const removed: string[] = [];
const storage: Storage = {
  async upload(path, bytes, type) {
    uploads.push({ path, bytes, type });
  },
  async remove(paths) {
    removed.push(...paths);
  },
};

const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith("https://challenges.cloudflare.com/")) {
    const token = (init?.body as URLSearchParams).get("response");
    return Response.json({ success: token === "valid-captcha-token" });
  }
  if (url.startsWith("https://geo.test/reverse")) {
    return Response.json({ features: [{ properties: { city: "Paris", citycode: "75056" } }] });
  }
  throw new Error("appel réseau inattendu : " + url);
};

const handler = createApiHandler({
  db: createPostgresDb(apiSql),
  storage,
  fetch: fakeFetch,
  env: { turnstileSecret: "secret", ipHashSecret: "x".repeat(32), allowedOrigins: [ORIGIN], reverseGeocodeUrl: "https://geo.test/reverse" },
});

function post(path: string, body: unknown, opts: { origin?: string | null; ip?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": opts.ip ?? "203.0.113.7" };
  if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN;
  return handler(new Request("https://x.supabase.co/functions/v1/api" + path, { method: "POST", headers, body: JSON.stringify(body) }));
}

const CAPTCHA = { captcha: "valid-captcha-token" };

describe("api : signalement", () => {
  it("crée un signalement anonyme avec la commune géocodée côté serveur", async () => {
    const res = await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal", "blankets"], city_name: "Injection" });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.status).toBe("published");
    expect(body.token).toMatch(/^r_/);
    const [rep] = await sql.unsafe(`select city_name, city_code, ip_hash from app.reports`);
    expect(rep).toMatchObject({ city_name: "Paris", city_code: "75056" });
    expect(rep!.ip_hash).toMatch(/^ip:[0-9a-f]{32}$/);
    expect(rep!.ip_hash).not.toContain("203.0.113.7");
  });

  it("refuse sans Turnstile valide, hors origine autorisée, ou avec le pot de miel rempli", async () => {
    expect((await post("/reports", { ...PARIS, categories: ["meal"] })).status).toBe(403);
    expect((await post("/reports", { captcha: "faux-jeton-123", ...PARIS, categories: ["meal"] })).status).toBe(403);
    expect((await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal"] }, { origin: "https://pirate.test" })).status).toBe(403);
    expect((await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal"] }, { origin: null })).status).toBe(403);
    expect((await post("/reports", { ...CAPTCHA, website: "spam", ...PARIS, categories: ["meal"] })).status).toBe(403);
    expect(await sql.unsafe(`select * from app.reports`)).toHaveLength(0);
  });

  it("renvoie des codes d'erreur stables", async () => {
    const bad = await post("/reports", { ...CAPTCHA, lat: 40.4, lng: -3.7, categories: ["meal"] });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "out_of_area" });
    const contact = await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal"], comment: "06 11 22 33 44" });
    expect(await contact.json()).toEqual({ error: "comment_contact_info" });
    const notJson = await handler(new Request("https://x/functions/v1/api/reports", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: "{" }));
    expect(notJson.status).toBe(400);
  });

  it("applique la limitation de débit par empreinte d'IP", async () => {
    for (let i = 0; i < 6; i++) {
      expect((await post("/reports", { ...CAPTCHA, lat: 44 + i * 0.5, lng: 2, categories: ["meal"] }, { ip: "198.51.100.1" })).status).toBe(201);
    }
    const res = await post("/reports", { ...CAPTCHA, lat: 47.6, lng: 2, categories: ["meal"] }, { ip: "198.51.100.1" });
    expect(res.status).toBe(429);
    expect((await post("/reports", { ...CAPTCHA, lat: 47.6, lng: 2, categories: ["meal"] }, { ip: "198.51.100.2" })).status).toBe(201);
  });

  it("nettoie l'EXIF de la photo avant stockage et la place en validation", async () => {
    uploads.length = 0;
    const form = new FormData();
    form.set("data", JSON.stringify({ ...CAPTCHA, ...PARIS, categories: ["meal"] }));
    form.set("photo", new Blob([jpegWithExif() as BlobPart], { type: "image/jpeg" }), "x.jpg");
    const res = await handler(new Request("https://x/functions/v1/api/reports", { method: "POST", headers: { origin: ORIGIN }, body: form }));
    expect(res.status).toBe(201);
    expect((await res.json()).photo).toBe("pending_review");
    expect(uploads).toHaveLength(1);
    const text = Buffer.from(uploads[0]!.bytes).toString("latin1");
    expect(text).not.toContain("Exif");
    expect(text).not.toContain("GPS");
    expect(uploads[0]!.type).toBe("image/jpeg");
    const [rep] = await sql.unsafe(`select photo_status, photo_path from app.reports`);
    expect(rep!.photo_status).toBe("pending");
    expect(rep!.photo_path).toBe(uploads[0]!.path);
  });

  it("refuse un fichier qui n'est pas une image", async () => {
    const form = new FormData();
    form.set("data", JSON.stringify({ ...CAPTCHA, ...PARIS, categories: ["meal"] }));
    form.set("photo", new Blob(["<svg onload=alert(1)>"], { type: "image/jpeg" }), "x.jpg");
    const res = await handler(new Request("https://x/functions/v1/api/reports", { method: "POST", headers: { origin: ORIGIN }, body: form }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "photo_invalid" });
    expect(await sql.unsafe(`select * from app.reports`)).toHaveLength(0);
  });
});

describe("api : aide, jetons, abus, notifications", () => {
  it("parcours complet : intention, confirmation, statut, retrait par l'auteur", async () => {
    const rep = await (await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal"] })).json();
    const needId = rep.need_ids[0];
    const help = await post(`/needs/${needId}/help`, { ...CAPTCHA, quantity: 2 });
    expect(help.status).toBe(201);
    const h = await help.json();
    expect(h.need_status).toBe("planned");
    const st = await (await post("/tokens/status", { tokens: [h.token, rep.token, "n'importe quoi"] })).json();
    expect(st.items[0]).toMatchObject({ type: "help", status: "declared" });
    expect(st.items[1]).toMatchObject({ type: "report" });
    expect(st.items[2]).toBeNull();
    const done = await (await post("/help/action", { token: h.token, action: "deliver" })).json();
    expect(done.need_status).toBe("delivered");
    const del = await post("/reports/action", { token: rep.token, action: "delete" });
    expect(del.status).toBe(200);
    expect((await sql.unsafe(`select moderation from app.reports`))[0]!.moderation).toBe("removed");
  });

  it("reconfirme plusieurs besoins d'une zone avec une seule vérification", async () => {
    const rep = await (await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal", "blankets"] })).json();
    expect((await post("/needs/reconfirm", { need_ids: rep.need_ids })).status).toBe(403);
    const res = await post("/needs/reconfirm", { ...CAPTCHA, need_ids: rep.need_ids });
    expect(res.status).toBe(200);
    expect((await res.json()).items).toHaveLength(2);
    const rows = await sql.unsafe(`select confirmations from app.needs`);
    expect(rows.every((r) => r.confirmations === 2)).toBe(true);
    expect((await post("/needs/reconfirm", { ...CAPTCHA, need_ids: ["pas-un-uuid"] })).status).toBe(400);
  });

  it("refuse les identifiants et jetons malformés", async () => {
    expect((await post("/needs/1;drop/help", CAPTCHA)).status).toBe(400);
    expect((await post("/help/action", { token: "r_abc", action: "deliver" })).status).toBe(404);
    expect((await post("/reports/action", { token: "r_" + "a".repeat(32), action: "drop" })).status).toBe(400);
  });

  it("reçoit une demande de retrait sans compte", async () => {
    const rep = await (await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal"] })).json();
    const res = await post("/abuse", { ...CAPTCHA, report_id: rep.report_id, reason: "removal_request" });
    expect(res.status).toBe(201);
    expect((await res.json()).hidden).toBe(true);
  });

  it("n'accepte que des services push connus (anti-SSRF)", async () => {
    const sub = (endpoint: string) => ({ ...CAPTCHA, subscription: { endpoint, keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) } }, lat: 48.86, lng: 2.35, radius_km: 10, lang: "fr" });
    expect((await post("/push/subscribe", sub("http://169.254.169.254/latest"))).status).toBe(400);
    expect((await post("/push/subscribe", sub("https://evil.test/fcm.googleapis.com"))).status).toBe(400);
    expect((await post("/push/subscribe", sub("https://fcm.googleapis.com/fcm/send/abc"))).status).toBe(201);
    expect((await post("/push/subscribe", { ...sub("https://fcm.googleapis.com/fcm/send/abc"), radius_km: 7 })).status).toBe(400);
    expect((await post("/push/unsubscribe", { endpoint: "https://fcm.googleapis.com/fcm/send/abc" })).status).toBe(200);
  });

  it("CORS : répond uniquement à l'origine autorisée", async () => {
    const ok = await handler(new Request("https://x/functions/v1/api/reports", { method: "OPTIONS", headers: { origin: ORIGIN } }));
    expect(ok.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const ko = await handler(new Request("https://x/functions/v1/api/reports", { method: "OPTIONS", headers: { origin: "https://pirate.test" } }));
    expect(ko.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("cron : maintenance et notifications chiffrées", () => {
  const vapid = webpush.generateVAPIDKeys();
  const sent: Array<{ url: string; headers: Record<string, string>; body: Uint8Array }> = [];
  const pushFetch: typeof fetch = async (input, init) => {
    sent.push({ url: String(input), headers: init!.headers as Record<string, string>, body: init!.body as Uint8Array });
    return new Response(null, { status: String(input).endsWith("/gone") ? 410 : 201 });
  };
  const cron = createCronHandler({
    db: createPostgresDb(apiSql),
    storage,
    cronSecret: "c".repeat(40),
    sendPush: createWebPushSender(webpush as never, pushFetch, { publicKey: vapid.publicKey, privateKey: vapid.privateKey, subject: "mailto:test@example.org" }),
  });
  const run = (secret: string) => cron(new Request("https://x/functions/v1/cron", { method: "POST", headers: { authorization: `Bearer ${secret}` } }));

  // Clés client réelles (P-256) pour que le chiffrement aes128gcm soit effectivement exécuté.
  async function clientKeys() {
    const { generateKeyPairSync, randomBytes } = await import("node:crypto");
    const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const raw = publicKey.export({ format: "jwk" });
    const p256dh = Buffer.concat([Buffer.from([4]), Buffer.from(raw.x!, "base64url"), Buffer.from(raw.y!, "base64url")]).toString("base64url");
    return { p256dh, auth: randomBytes(16).toString("base64url") };
  }

  it("refuse sans le secret partagé", async () => {
    expect((await run("mauvais")).status).toBe(403);
  });

  it("envoie des notifications chiffrées et supprime les abonnements expirés", async () => {
    sent.length = 0;
    for (const ep of ["https://fcm.googleapis.com/fcm/send/ok", "https://fcm.googleapis.com/fcm/send/gone"]) {
      const k = await clientKeys();
      await post("/push/subscribe", { ...CAPTCHA, subscription: { endpoint: ep, keys: k }, lat: 48.86, lng: 2.35, radius_km: 5, lang: "fr" }, { ip: ep });
    }
    await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal"] });
    const res = await run("c".repeat(40));
    expect(res.status).toBe(200);
    const s = await res.json();
    expect(s).toMatchObject({ push_sent: 1, push_failed: 1 });
    expect(sent).toHaveLength(2);
    expect(sent[0]!.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(sent[0]!.headers.Authorization).toMatch(/^vapid t=/);
    // la charge utile est chiffrée : aucun texte lisible
    expect(Buffer.from(sent[0]!.body).toString("utf8")).not.toContain("Paris");
    const subs = await sql.unsafe(`select endpoint from app.push_subscriptions`);
    expect(subs.map((x) => x.endpoint)).toEqual(["https://fcm.googleapis.com/fcm/send/ok"]);
  });

  it("efface du stockage les photos des signalements retirés", async () => {
    removed.length = 0;
    const rep = await (await post("/reports", { ...CAPTCHA, ...PARIS, categories: ["meal"] })).json();
    await sql.unsafe(`select app.attach_photo($1, $2)`, [rep.report_id, `${rep.report_id}/p.jpg`]);
    await post("/reports/action", { token: rep.token, action: "delete" });
    await run("c".repeat(40));
    expect(removed).toEqual([`${rep.report_id}/p.jpg`]);
    expect(await sql.unsafe(`select * from app.storage_deletions where done_at is null`)).toHaveLength(0);
  });
});
