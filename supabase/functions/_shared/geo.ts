// Outils géographiques partagés. La maille est calculée à l'identique en SQL
// (app.snap) ; la version serveur fait foi.

export interface LatLng {
  lat: number;
  lng: number;
}

const M_PER_DEG_LAT = 111320;

/** Arrondit une position au centre d'une maille d'environ `meters` mètres. */
export function snapToCell(lat: number, lng: number, meters: number): LatLng {
  const dLat = meters / M_PER_DEG_LAT;
  const cLat = (Math.floor(lat / dLat) + 0.5) * dLat;
  const dLng = meters / (M_PER_DEG_LAT * Math.max(Math.cos((cLat * Math.PI) / 180), 0.01));
  const cLng = (Math.floor(lng / dLng) + 0.5) * dLng;
  return { lat: round6(cLat), lng: round6(cLng) };
}

export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** Distance orthodromique en kilomètres (formule de haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Emprises (sud, ouest, nord, est) de la France métropolitaine et des outre-mer. */
export const FRANCE_BOUNDS: ReadonlyArray<readonly [number, number, number, number]> = [
  [41.2, -5.5, 51.3, 9.8], // Métropole et Corse
  [15.8, -61.9, 16.6, -60.9], // Guadeloupe
  [17.8, -63.2, 18.2, -62.7], // Saint-Martin, Saint-Barthélemy
  [14.3, -61.3, 14.95, -60.75], // Martinique
  [2.0, -54.7, 5.9, -51.5], // Guyane
  [-21.45, 55.15, -20.8, 55.9], // La Réunion
  [-13.1, 44.9, -12.55, 45.35], // Mayotte
  [46.7, -56.5, 47.2, -56.0], // Saint-Pierre-et-Miquelon
  [-23.0, 163.5, -19.5, 168.2], // Nouvelle-Calédonie
  [-28.0, -155.0, -7.5, -134.0], // Polynésie française
  [-14.4, -178.3, -13.1, -176.0], // Wallis-et-Futuna
];

export function isInFrance(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return FRANCE_BOUNDS.some(([s, w, n, e]) => lat >= s && lat <= n && lng >= w && lng <= e);
}

/** Arrondi grossier envoyé lors d'une recherche (~1 km) : la position de
 *  l'utilisateur n'est jamais transmise avec précision. */
export function coarse(lat: number, lng: number): LatLng {
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
}
