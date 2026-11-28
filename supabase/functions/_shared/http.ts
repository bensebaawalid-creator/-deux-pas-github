// Utilitaires HTTP communs aux fonctions Edge.
import { ERROR_CODES, type ErrorCode } from "./domain.ts";

export class ApiError extends Error {
  code: ErrorCode;
  status: number;
  constructor(code: ErrorCode, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const STATUS: Partial<Record<ErrorCode, number>> = {
  captcha_failed: 403,
  forbidden: 403,
  rate_limited: 429,
  not_found: 404,
  invalid_token: 404,
  invalid_state: 409,
  photo_too_large: 413,
  server_error: 500,
};

/** Convertit une erreur PostgreSQL métier (message = code) en ApiError. */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const msg = (e as { message?: string })?.message ?? "";
  if ((ERROR_CODES as readonly string[]).includes(msg)) {
    const code = msg as ErrorCode;
    return new ApiError(code, STATUS[code] ?? 400);
  }
  return new ApiError("server_error", 500);
}

export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const h: Record<string, string> = { Vary: "Origin" };
  if (origin && allowed.includes(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS";
    h["Access-Control-Allow-Headers"] = "authorization, apikey, content-type, x-client-info";
    h["Access-Control-Max-Age"] = "600";
  }
  return h;
}

export function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? "unknown";
}

const enc = new TextEncoder();

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Empreinte d'IP à rotation quotidienne : impossible de suivre quelqu'un d'un jour
 *  à l'autre, et l'adresse IP elle-même n'est jamais stockée. */
export async function rateKey(ip: string, secret: string, now: Date): Promise<string> {
  const day = now.toISOString().slice(0, 10);
  return "ip:" + (await hmacHex(secret, day + "|" + ip)).slice(0, 32);
}

export function timingSafeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function verifyTurnstile(
  fetchImpl: typeof fetch,
  secret: string,
  token: unknown,
  ip: string,
): Promise<boolean> {
  if (typeof token !== "string" || token.length < 10 || token.length > 4096) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip !== "unknown") body.set("remoteip", ip);
  try {
    const res = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TOKEN_RE = /^[rh]_[A-Za-z0-9_-]{32}$/;
