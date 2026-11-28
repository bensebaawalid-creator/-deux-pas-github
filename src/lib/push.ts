// Notifications Web Push facultatives. L'utilisateur choisit une zone et un rayon ;
// sa position n'est jamais suivie. Désactivation immédiate possible.
import { api } from "./api.ts";
import { config } from "./config.ts";
import { KEYS, readJson, removeKey, writeJson } from "./storage.ts";

export interface PushState {
  endpoint: string;
  radiusKm: number;
  label: string;
}

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export const pushConfigured = () => Boolean(config.vapidPublicKey);

export function getPushState(): PushState | null {
  return readJson<PushState | null>(KEYS.push, null);
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function enablePush(opts: { lat: number; lng: number; label: string; radiusKm: number; lang: string; captcha: string }) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("denied");
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey) }));
  await api("/push/subscribe", {
    subscription: sub.toJSON() as unknown as Record<string, unknown>,
    lat: opts.lat,
    lng: opts.lng,
    radius_km: opts.radiusKm,
    lang: opts.lang,
    captcha: opts.captcha,
  });
  writeJson(KEYS.push, { endpoint: sub.endpoint, radiusKm: opts.radiusKm, label: opts.label } satisfies PushState);
}

export async function disablePush() {
  const state = getPushState();
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    const endpoint = sub?.endpoint ?? state?.endpoint;
    if (endpoint) await api("/push/unsubscribe", { endpoint }).catch(() => {});
    await sub?.unsubscribe();
  } finally {
    removeKey(KEYS.push);
  }
}
