// Configuration publique (variables VITE_*). Aucun secret ici.
const env = import.meta.env;

const supabaseUrl = (env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");

export const config = {
  appEnv: (env.VITE_APP_ENV ?? (env.DEV ? "development" : "production")) as string,
  version: "1.0.0",
  supabaseUrl,
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY ?? "",
  apiUrl: (env.VITE_API_URL ?? (supabaseUrl ? `${supabaseUrl}/functions/v1/api` : "")).replace(/\/$/, ""),
  turnstileSiteKey: env.VITE_TURNSTILE_SITE_KEY ?? "",
  vapidPublicKey: env.VITE_VAPID_PUBLIC_KEY ?? "",
  tileUrl: env.VITE_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  tileAttribution:
    env.VITE_TILE_ATTRIBUTION ||
    '© <a href="https://www.openstreetmap.org/copyright">les contributeurs OpenStreetMap</a>',
  tileMaxZoom: Number(env.VITE_TILE_MAX_ZOOM || 19),
  geocoder: (env.VITE_GEOCODER || "geopf") as "geopf" | "nominatim",
  geocoderUrl: env.VITE_GEOCODER_URL || "https://data.geopf.fr/geocodage/search",
  adminPath: env.VITE_ADMIN_PATH || "/equipe",
  publisherName: env.VITE_PUBLISHER_NAME ?? "",
  contactEmail: env.VITE_CONTACT_EMAIL ?? "",
};

export const isConfigured = Boolean(config.supabaseUrl && config.supabaseAnonKey);

/** Contournement Turnstile réservé au développement local et aux tests automatisés.
 *  Le serveur de production le refuse (vérification Cloudflare réelle). */
export const captchaBypass =
  config.turnstileSiteKey === "dev-bypass" && (env.DEV || config.appEnv === "test" || config.appEnv === "development");

/** France métropolitaine par défaut. */
export const DEFAULT_VIEW = { lat: 46.6, lng: 2.4, zoom: 6 };

export const RADII_KM = [1, 2, 5, 10, 20, 50] as const;
