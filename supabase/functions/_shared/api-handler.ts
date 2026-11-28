// Fonction Edge « api » : toutes les écritures anonymes passent par ici.
// Contrôles : origine (CORS), Cloudflare Turnstile, limitation de débit par
// empreinte d'IP tournante, validation, nettoyage des photos. La base refait
// systématiquement la validation (source de vérité).
import { ABUSE_REASONS, isAllowedPushEndpoint, LANGS, PUSH_RADII, MAX_QUANTITY } from "./domain.ts";
import { coarse, isInFrance } from "./geo.ts";
import {
  ApiError, clientIp, corsHeaders, json, rateKey, toApiError, TOKEN_RE, UUID_RE, verifyTurnstile,
} from "./http.ts";
import { ImageError, IMAGE_MIME, PHOTO_MAX_BYTES, sanitizeImage } from "./image.ts";

/** Fonctions SQL du schéma app appelables par l'API (liste blanche). */
export type AppFn =
  | "create_report" | "attach_photo" | "reconfirm_need" | "declare_help" | "help_action"
  | "report_action" | "token_status" | "abuse_report" | "push_subscribe" | "push_unsubscribe"
  | "count_usage" | "run_maintenance" | "pending_storage_deletions" | "storage_deleted"
  | "push_batch" | "push_result";

export interface Db {
  /** Appelle app.<fn>(...) et renvoie la valeur scalaire. */
  call<T = unknown>(fn: AppFn, args: unknown[]): Promise<T>;
  /** Appelle une fonction ensembliste : select * from app.<fn>(...). */
  rows<T = Record<string, unknown>>(fn: AppFn, args: unknown[]): Promise<T[]>;
}

export interface Storage {
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(paths: string[]): Promise<void>;
}

export interface ApiEnv {
  turnstileSecret: string;
  ipHashSecret: string;
  allowedOrigins: string[];
  reverseGeocodeUrl?: string;
}

export interface ApiDeps {
  db: Db;
  storage: Storage;
  env: ApiEnv;
  fetch: typeof fetch;
  now?: () => Date;
  log?: (msg: string, extra?: unknown) => void;
}

const MAX_BODY = PHOTO_MAX_BYTES + 64 * 1024;

type Body = Record<string, unknown>;

function str(v: unknown, max: number): string | null {
  return typeof v === "string" && v.length <= max ? v : null;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Commune approximative (Géoplateforme IGN) à partir d'un point arrondi à ~1 km. */
async function reverseCity(deps: ApiDeps, lat: number, lng: number): Promise<{ city_name?: string; city_code?: string }> {
  const base = deps.env.reverseGeocodeUrl;
  if (!base) return {};
  const p = coarse(lat, lng);
  try {
    const url = `${base}?lon=${p.lng}&lat=${p.lat}&index=address&limit=1`;
    const res = await deps.fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return {};
    const data = (await res.json()) as { features?: Array<{ properties?: Record<string, unknown> }> };
    const props = data.features?.[0]?.properties ?? {};
    const city = str(props.city, 80) ?? undefined;
    const code = str(props.citycode, 5) ?? undefined;
    return { city_name: city, city_code: code };
  } catch {
    return {};
  }
}

export function createApiHandler(deps: ApiDeps) {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? (() => {});

  async function requireCaptcha(body: Body, ip: string) {
    const ok = await verifyTurnstile(deps.fetch, deps.env.turnstileSecret, body.captcha, ip);
    if (!ok) throw new ApiError("captcha_failed", 403);
  }

  async function readBody(req: Request): Promise<{ body: Body; photo: Uint8Array | null }> {
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > MAX_BODY) throw new ApiError("photo_too_large", 413);
    const type = req.headers.get("content-type") ?? "";
    if (type.startsWith("multipart/form-data")) {
      const form = await req.formData();
      const raw = form.get("data");
      if (typeof raw !== "string" || raw.length > 20000) throw new ApiError("bad_request");
      const body = JSON.parse(raw) as Body;
      const file = form.get("photo");
      let photo: Uint8Array | null = null;
      if (file && typeof file !== "string") {
        if (file.size > PHOTO_MAX_BYTES) throw new ApiError("photo_too_large", 413);
        photo = new Uint8Array(await file.arrayBuffer());
      }
      return { body, photo };
    }
    if (type.startsWith("application/json")) {
      const text = await req.text();
      if (text.length > 20000) throw new ApiError("bad_request");
      const body = JSON.parse(text) as unknown;
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError("bad_request");
      return { body: body as Body, photo: null };
    }
    throw new ApiError("bad_request");
  }

  async function createReport(body: Body, photo: Uint8Array | null, ip: string, key: string) {
    await requireCaptcha(body, ip);
    const lat = num(body.lat);
    const lng = num(body.lng);
    if (lat === null || lng === null) throw new ApiError("bad_request");
    if (!isInFrance(lat, lng)) throw new ApiError("out_of_area");
    const cleaned = photo ? sanitizeImage(photo) : null; // avant toute écriture
    const city = await reverseCity(deps, lat, lng);
    const payload = {
      lat, lng,
      categories: Array.isArray(body.categories) ? body.categories.slice(0, 7) : [],
      beneficiaries: body.beneficiaries ?? null,
      comment: str(body.comment, 1000),
      phone: str(body.phone, 40),
      phone_consent: body.phone_consent === true,
      reporter: body.reporter === "beneficiary" ? "beneficiary" : "citizen",
      consent: body.consent === true,
      ...city,
    };
    const result = await deps.db.call<Record<string, unknown>>("create_report", [payload, key]);
    if (cleaned && typeof result.report_id === "string") {
      const ext = cleaned.kind === "jpeg" ? "jpg" : cleaned.kind;
      const path = `${result.report_id}/${crypto.randomUUID()}.${ext}`;
      try {
        await deps.storage.upload(path, cleaned.bytes, IMAGE_MIME[cleaned.kind]);
        await deps.db.call("attach_photo", [result.report_id, path]);
        result.photo = "pending_review";
      } catch (e) {
        log("photo upload failed", String(e));
        result.photo = "failed";
      }
    }
    return result;
  }

  async function route(req: Request, path: string): Promise<{ status: number; body: unknown }> {
    if (req.method === "GET" && path === "/health") return { status: 200, body: { ok: true } };
    if (req.method !== "POST") throw new ApiError("not_found", 404);

    const ip = clientIp(req);
    const key = await rateKey(ip, deps.env.ipHashSecret, now());
    const { body, photo } = await readBody(req);
    if (photo && path !== "/reports") throw new ApiError("bad_request");
    // Pot de miel anti-robot : champ invisible qui doit rester vide.
    if (typeof body.website === "string" && body.website.length > 0) throw new ApiError("captcha_failed", 403);

    let m: RegExpMatchArray | null;
    if (path === "/reports") {
      return { status: 201, body: await createReport(body, photo, ip, key) };
    }
    if (path === "/needs/reconfirm") {
      // Plusieurs besoins d'une même zone, une seule vérification anti-robot.
      const ids = Array.isArray(body.need_ids) ? body.need_ids : [];
      if (ids.length < 1 || ids.length > 7 || !ids.every((x) => typeof x === "string" && UUID_RE.test(x))) {
        throw new ApiError("bad_request");
      }
      await requireCaptcha(body, ip);
      const items: unknown[] = [];
      for (const id of new Set(ids as string[])) items.push(await deps.db.call("reconfirm_need", [id, key, null]));
      return { status: 200, body: { items } };
    }
    if ((m = path.match(/^\/needs\/([^/]+)\/help$/))) {
      if (!UUID_RE.test(m[1]!)) throw new ApiError("bad_request");
      const qty = body.quantity === undefined ? 1 : num(body.quantity);
      if (qty === null || !Number.isInteger(qty) || qty < 1 || qty > MAX_QUANTITY) throw new ApiError("invalid_quantity");
      await requireCaptcha(body, ip);
      return { status: 201, body: await deps.db.call("declare_help", [m[1], qty, body.spontaneous === true, key]) };
    }
    if (path === "/help/action") {
      const token = str(body.token, 64);
      if (!token || !TOKEN_RE.test(token) || !token.startsWith("h_")) throw new ApiError("invalid_token", 404);
      if (body.action !== "deliver" && body.action !== "cancel") throw new ApiError("bad_request");
      const qty = body.quantity === undefined || body.quantity === null ? null : num(body.quantity);
      return { status: 200, body: await deps.db.call("help_action", [token, body.action, qty, key]) };
    }
    if (path === "/reports/action") {
      const token = str(body.token, 64);
      if (!token || !TOKEN_RE.test(token) || !token.startsWith("r_")) throw new ApiError("invalid_token", 404);
      const action = body.action;
      if (!["reconfirm", "resolve_need", "corroborate", "delete"].includes(String(action))) throw new ApiError("bad_request");
      const need = body.need_id == null ? null : str(body.need_id, 36);
      const intent = body.intent_id == null ? null : str(body.intent_id, 36);
      if ((need && !UUID_RE.test(need)) || (intent && !UUID_RE.test(intent))) throw new ApiError("bad_request");
      return { status: 200, body: await deps.db.call("report_action", [token, action, need, intent, key]) };
    }
    if (path === "/tokens/status") {
      const tokens = Array.isArray(body.tokens) ? body.tokens.slice(0, 50) : [];
      const out: unknown[] = [];
      for (const t of tokens) {
        if (typeof t === "string" && TOKEN_RE.test(t)) out.push(await deps.db.call("token_status", [t]));
        else out.push(null);
      }
      return { status: 200, body: { items: out } };
    }
    if (path === "/abuse") {
      const report = str(body.report_id, 36);
      if (!report || !UUID_RE.test(report)) throw new ApiError("bad_request");
      if (!(ABUSE_REASONS as readonly string[]).includes(String(body.reason))) throw new ApiError("bad_request");
      await requireCaptcha(body, ip);
      return { status: 201, body: await deps.db.call("abuse_report", [report, body.reason, str(body.details, 500), key, null]) };
    }
    if (path === "/push/subscribe") {
      const sub = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
      const endpoint = str(sub?.endpoint, 1000);
      if (!endpoint || !isAllowedPushEndpoint(endpoint)) throw new ApiError("push_endpoint_invalid");
      const lat = num(body.lat);
      const lng = num(body.lng);
      const radius = num(body.radius_km);
      if (lat === null || lng === null || !(PUSH_RADII as readonly number[]).includes(radius ?? -1)) throw new ApiError("bad_request");
      const lang = (LANGS as readonly string[]).includes(String(body.lang)) ? String(body.lang) : "fr";
      await requireCaptcha(body, ip);
      return {
        status: 201,
        body: await deps.db.call("push_subscribe", [endpoint, str(sub?.keys?.p256dh, 200), str(sub?.keys?.auth, 100), lat, lng, radius, lang, key]),
      };
    }
    if (path === "/push/unsubscribe") {
      const endpoint = str(body.endpoint, 1000);
      if (!endpoint) throw new ApiError("bad_request");
      return { status: 200, body: await deps.db.call("push_unsubscribe", [endpoint]) };
    }
    throw new ApiError("not_found", 404);
  }

  return async function handle(req: Request): Promise<Response> {
    const origin = req.headers.get("origin");
    const cors = corsHeaders(origin, deps.env.allowedOrigins);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    // Les écritures ne sont acceptées que depuis l'application elle-même.
    if (req.method === "POST" && (!origin || !deps.env.allowedOrigins.includes(origin))) {
      return json({ error: "forbidden" }, 403, cors);
    }
    const url = new URL(req.url);
    const path = url.pathname.replace(/^.*?\/api(?=\/|$)/, "") || "/";
    try {
      const { status, body } = await route(req, path);
      deps.db.call("count_usage", ["edge_api", 1]).catch(() => {});
      return json(body, status, cors);
    } catch (e) {
      if (e instanceof ImageError) return json({ error: e.code }, e.code === "photo_too_large" ? 413 : 400, cors);
      if (e instanceof SyntaxError) return json({ error: "bad_request" }, 400, cors);
      const err = toApiError(e);
      if (err.status >= 500) log("api error", String((e as Error)?.stack ?? e));
      return json({ error: err.code }, err.status, cors);
    }
  };
}
