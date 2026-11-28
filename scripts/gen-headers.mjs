// Génère dist/_headers (Cloudflare Pages) : en-têtes de sécurité et politique CSP
// calculée à partir de la configuration publique (domaines Supabase, tuiles, géocodeur).
import { readFileSync, writeFileSync, existsSync } from "node:fs";

function loadEnv() {
  const env = { ...process.env };
  for (const f of [".env", ".env.local", `.env.${process.env.NODE_ENV ?? "production"}`, `.env.${process.env.NODE_ENV ?? "production"}.local`]) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

export function origins(url) {
  if (!url) return [];
  try {
    if (url.includes("{s}")) return ["a", "b", "c"].map((s) => new URL(url.replace("{s}", s).replace(/\{[a-z]\}/g, "0")).origin);
    return [new URL(url.replace(/\{[a-z]\}/g, "0")).origin];
  } catch {
    return [];
  }
}

export function buildHeaders(env) {
  const supa = origins(env.VITE_SUPABASE_URL);
  const api = origins(env.VITE_API_URL);
  const tiles = origins(env.VITE_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png");
  const geocoder = origins(env.VITE_GEOCODER_URL || "https://data.geopf.fr/geocodage/search");
  const turnstile = "https://challenges.cloudflare.com";
  const uniq = (a) => [...new Set(a)].join(" ");
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${turnstile}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${uniq([...tiles, ...supa])}`,
    "font-src 'self'",
    `connect-src 'self' ${uniq([...supa, ...api, ...geocoder, ...supa.map((o) => o.replace("https://", "wss://"))])}`,
    `frame-src ${turnstile}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
  const admin = (env.VITE_ADMIN_PATH || "/equipe").replace(/\/$/, "");
  return `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(self), camera=(self), microphone=(), payment=(), usb=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/sw.js
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache

${admin}*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
`;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const env = loadEnv();
  writeFileSync("dist/_headers", buildHeaders(env));
  // Routage SPA : toutes les routes renvoient index.html.
  writeFileSync("dist/_redirects", "/*  /index.html  200\n");
  console.log("dist/_headers et dist/_redirects générés.");
}
