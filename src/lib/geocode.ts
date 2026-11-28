// Recherche de communes (ville ou code postal). Fournisseur configurable :
// - geopf : Géoplateforme IGN (service public, 50 requêtes/s/IP) — par défaut ;
// - nominatim : OpenStreetMap (1 requête/s, pas d'autocomplétion : recherche à la validation).
// Résultats mis en cache dans la session pour limiter les appels.
import { config } from "./config.ts";

export interface Place {
  label: string;
  lat: number;
  lng: number;
  postcode?: string;
}

const cache = new Map<string, Place[]>();

export const geocoderSupportsAutocomplete = config.geocoder === "geopf";

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const key = config.geocoder + "|" + q.toLowerCase();
  const hit = cache.get(key);
  if (hit) return hit;
  let places: Place[];
  if (config.geocoder === "nominatim") {
    const url = new URL(config.geocoderUrl || "https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("countrycodes", "fr");
    url.searchParams.set("limit", "5");
    url.searchParams.set("q", q);
    const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("geocoder");
    const data = (await res.json()) as Array<{ display_name: string; lat: string; lon: string }>;
    places = data.map((d) => ({ label: d.display_name, lat: Number(d.lat), lng: Number(d.lon) }));
  } else {
    const url = new URL(config.geocoderUrl);
    url.searchParams.set("q", q);
    url.searchParams.set("index", "address");
    url.searchParams.set("type", "municipality");
    url.searchParams.set("limit", "6");
    if (/^\d{5}$/.test(q)) url.searchParams.set("postcode", q);
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error("geocoder");
    const data = (await res.json()) as {
      features?: Array<{ geometry: { coordinates: [number, number] }; properties: { label?: string; city?: string; postcode?: string } }>;
    };
    places = (data.features ?? []).map((f) => ({
      label: [f.properties.city ?? f.properties.label, f.properties.postcode].filter(Boolean).join(" "),
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
      postcode: f.properties.postcode,
    }));
  }
  cache.set(key, places);
  return places;
}

/** Géolocalisation ponctuelle, à la demande explicite de l'utilisateur.
 *  Aucun suivi continu (jamais de watchPosition), rien n'est stocké. */
export function locateOnce(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("unsupported"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(e),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 },
    );
  });
}
