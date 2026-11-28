// Constantes métier partagées.

export const CATEGORY_CODES = ["meal", "water", "clothes", "shoes", "blankets", "hygiene", "other"] as const;
export type CategoryCode = (typeof CATEGORY_CODES)[number];

export const NEED_STATUSES = ["active", "planned", "delivered", "expired"] as const;
export type NeedStatus = (typeof NEED_STATUSES)[number];

export const LANGS = ["fr", "en", "ar", "es", "uk", "ro"] as const;
export type Lang = (typeof LANGS)[number];

export const PUSH_RADII = [5, 10, 20] as const;

export const ABUSE_REASONS = [
  "identifying",
  "personal_data",
  "removal_request",
  "obsolete",
  "abusive",
  "other",
] as const;
export type AbuseReason = (typeof ABUSE_REASONS)[number];

export const MAX_BENEFICIARIES = 50;
export const MAX_QUANTITY = 50;

/** Codes d'erreur renvoyés par l'API (traduits côté client). */
export const ERROR_CODES = [
  "bad_request",
  "captcha_failed",
  "rate_limited",
  "out_of_area",
  "invalid_category",
  "invalid_beneficiaries",
  "comment_too_long",
  "comment_contact_info",
  "phone_invalid",
  "phone_consent_required",
  "photo_invalid",
  "photo_too_large",
  "not_found",
  "invalid_token",
  "invalid_state",
  "invalid_quantity",
  "push_endpoint_invalid",
  "forbidden",
  "server_error",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** Services Web Push connus : le serveur n'envoie de requêtes qu'à ces hôtes (anti-SSRF). */
export const PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
] as const;

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOST_SUFFIXES.some((s) => host === s || host.endsWith("." + s));
}

/** Format de téléphone accepté (privé) : français ou international. */
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s.\-()]/g, "");
  if (/^0[1-9][0-9]{8}$/.test(compact)) return compact;
  if (/^\+[1-9][0-9]{7,14}$/.test(compact)) return compact;
  if (/^00[1-9][0-9]{7,14}$/.test(compact)) return "+" + compact.slice(2);
  return null;
}
