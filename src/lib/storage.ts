// Stockage local tolérant aux erreurs (navigation privée, stockage bloqué).
// Seules des préférences et les jetons anonymes de l'utilisateur sont conservés,
// sur son propre appareil.

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage indisponible : l'application fonctionne sans */
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export const KEYS = {
  actions: "adp-actions",
  prefs: "adp-prefs",
  lastNeeds: "adp-last-needs",
  push: "adp-push",
  draft: "adp-report-draft",
} as const;

export function clearAllLocal(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("adp-")) localStorage.removeItem(k);
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Mes actions (jetons anonymes)
// ---------------------------------------------------------------------------
export interface StoredAction {
  token: string;
  kind: "report" | "help";
  id: string; // report_id ou intent_id
  needId?: string;
  reportId?: string;
  categories: string[];
  city?: string | null;
  createdAt: string;
}

export function listActions(): StoredAction[] {
  const list = readJson<StoredAction[]>(KEYS.actions, []);
  return Array.isArray(list) ? list.filter((a) => a && typeof a.token === "string") : [];
}

export function addAction(a: StoredAction): void {
  const list = listActions().filter((x) => x.token !== a.token);
  list.unshift(a);
  writeJson(KEYS.actions, list.slice(0, 100));
  window.dispatchEvent(new Event("adp-actions"));
}

export function forgetAction(token: string): void {
  writeJson(KEYS.actions, listActions().filter((x) => x.token !== token));
  window.dispatchEvent(new Event("adp-actions"));
}
