// Regroupement des besoins par signalement (une zone, plusieurs besoins indépendants)
// et chargement avec repli hors connexion.
import { useCallback, useEffect, useRef, useState } from "react";
import type { NeedStatus } from "../../supabase/functions/_shared/domain.ts";
import { AppError, publicApi, type PublicNeed } from "./api.ts";
import { coarse } from "../../supabase/functions/_shared/geo.ts";

export interface ReportGroup {
  report_id: string;
  cell_lat: number;
  cell_lng: number;
  precision_m: number;
  city_name: string | null;
  distance_km: number;
  beneficiaries: number | null;
  comment: string | null;
  source: PublicNeed["source"];
  association_name: string | null;
  needs_verification: boolean;
  verified: boolean;
  is_demo: boolean;
  last_confirmed_at: string;
  status: NeedStatus;
  needs: PublicNeed[];
}

const STATUS_RANK: Record<NeedStatus, number> = { active: 0, planned: 1, delivered: 2, expired: 3 };

export function groupNeeds(needs: PublicNeed[], sort: "distance" | "recent"): ReportGroup[] {
  const map = new Map<string, ReportGroup>();
  for (const n of needs) {
    let g = map.get(n.report_id);
    if (!g) {
      g = {
        report_id: n.report_id, cell_lat: n.cell_lat, cell_lng: n.cell_lng, precision_m: n.precision_m,
        city_name: n.city_name, distance_km: n.distance_km, beneficiaries: n.beneficiaries, comment: n.comment,
        source: n.source, association_name: n.association_name, needs_verification: n.needs_verification,
        verified: n.verified, is_demo: n.is_demo, last_confirmed_at: n.last_confirmed_at, status: n.status, needs: [],
      };
      map.set(n.report_id, g);
    }
    g.needs.push(n);
    if (n.last_confirmed_at > g.last_confirmed_at) g.last_confirmed_at = n.last_confirmed_at;
    if (STATUS_RANK[n.status] < STATUS_RANK[g.status]) g.status = n.status;
  }
  const groups = [...map.values()];
  for (const g of groups) g.needs.sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.category.localeCompare(b.category));
  groups.sort((a, b) =>
    sort === "recent"
      ? b.last_confirmed_at.localeCompare(a.last_confirmed_at)
      : a.distance_km - b.distance_km || b.last_confirmed_at.localeCompare(a.last_confirmed_at),
  );
  return groups;
}

interface CacheEntry {
  at: string;
  needs: PublicNeed[];
}
const SESSION_KEY = "adp-last-needs";

export interface NeedsState {
  needs: PublicNeed[];
  loading: boolean;
  error: AppError | null;
  offlineSince: string | null;
  reload: () => void;
}

/** Charge les besoins autour d'un point. La position envoyée est arrondie (~1 km). */
export function useNeeds(center: { lat: number; lng: number } | null, radiusKm: number, categories: string[]): NeedsState {
  const [needs, setNeeds] = useState<PublicNeed[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [offlineSince, setOfflineSince] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const ctrl = useRef<AbortController | null>(null);
  const catKey = categories.join(",");

  useEffect(() => {
    if (!center) return;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setLoading(true);
    setError(null);
    const p = coarse(center.lat, center.lng);
    publicApi
      .needs(p.lat, p.lng, radiusKm, catKey ? catKey.split(",") : null, c.signal)
      .then((rows) => {
        setNeeds(rows);
        setOfflineSince(null);
        try {
          sessionStorage.setItem(SESSION_KEY, JSON.stringify({ at: new Date().toISOString(), needs: rows } satisfies CacheEntry));
        } catch {
          /* ignore */
        }
      })
      .catch((e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        const err = e instanceof AppError ? e : new AppError("server_error");
        if (err.code === "network") {
          try {
            const cached = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null") as CacheEntry | null;
            if (cached) {
              setNeeds(cached.needs);
              setOfflineSince(cached.at);
              return;
            }
          } catch {
            /* ignore */
          }
        }
        setError(err);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [center?.lat, center?.lng, radiusKm, catKey, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setTick((x) => x + 1), []);
  return { needs, loading, error, offlineSince, reload };
}
