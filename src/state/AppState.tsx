// État partagé de l'application : zone recherchée, rayon, filtres, préférences.
// La zone recherchée n'est jamais enregistrée durablement (vie privée).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CategoryCode } from "../../supabase/functions/_shared/domain.ts";
import { KEYS, readJson, writeJson } from "../lib/storage.ts";

export interface Center {
  lat: number;
  lng: number;
  label?: string;
  source: "search" | "gps" | "map" | "link";
}

export interface Prefs {
  radiusKm: number;
  categories: CategoryCode[];
  view: "map" | "list";
  sort: "distance" | "recent";
  reduceMotion: boolean;
}

const DEFAULT_PREFS: Prefs = { radiusKm: 5, categories: [], view: "map", sort: "distance", reduceMotion: false };

interface AppStateValue {
  center: Center | null;
  setCenter: (c: Center | null) => void;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
}

const Ctx = createContext<AppStateValue | null>(null);

function initialCenter(): Center | null {
  // Lien d'une notification : /?lat=48.85&lng=2.35 (zone arrondie, jamais une position individuelle)
  const q = new URLSearchParams(window.location.search);
  const lat = Number(q.get("lat"));
  const lng = Number(q.get("lng"));
  if (q.has("lat") && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    return { lat, lng, source: "link" };
  }
  return null;
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [center, setCenter] = useState<Center | null>(initialCenter);
  const [prefs, setPrefsState] = useState<Prefs>(() => ({ ...DEFAULT_PREFS, ...readJson<Partial<Prefs>>(KEYS.prefs, {}) }));

  const setPrefs = useCallback((p: Partial<Prefs>) => {
    setPrefsState((old) => {
      const next = { ...old, ...p };
      writeJson(KEYS.prefs, next);
      return next;
    });
  }, []);

  useEffect(() => {
    const systemReduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.documentElement.dataset.reduceMotion = prefs.reduceMotion || systemReduce ? "true" : "false";
  }, [prefs.reduceMotion]);

  const value = useMemo(() => ({ center, setCenter, prefs, setPrefs }), [center, prefs, setPrefs]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState(): AppStateValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("AppStateProvider manquant");
  return v;
}

export function motionReduced(): boolean {
  return document.documentElement.dataset.reduceMotion === "true";
}
