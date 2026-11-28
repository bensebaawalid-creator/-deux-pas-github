// Recherche de commune (ville ou code postal) avec liste de suggestions accessible (combobox).
import { LocateFixed, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { geocoderSupportsAutocomplete, locateOnce, searchPlaces, type Place } from "../lib/geocode.ts";
import type { Center } from "../state/AppState.tsx";

export function SearchBox({ onCenter, compact = false }: { onCenter: (c: Center) => void; compact?: boolean }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [msg, setMsg] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const listId = useId();
  const ctrl = useRef<AbortController | null>(null);
  // Après un choix, le champ reçoit le libellé : on n'y relance pas l'autocomplétion.
  const skipNext = useRef(false);

  async function run(query: string) {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    try {
      const r = await searchPlaces(query, c.signal);
      setResults(r);
      setOpen(true);
      setActive(-1);
      setMsg(r.length === 0 ? t("home.searchNoResult") : null);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setMsg(t("home.searchError"));
    }
  }

  useEffect(() => {
    if (!geocoderSupportsAutocomplete) return;
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    if (q.trim().length < 3) {
      setResults([]);
      setOpen(false);
      return;
    }
    const h = setTimeout(() => void run(q), 350);
    return () => clearTimeout(h);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(p: Place) {
    ctrl.current?.abort();
    skipNext.current = true;
    setQ(p.label);
    setOpen(false);
    setMsg(null);
    onCenter({ lat: p.lat, lng: p.lng, label: p.label, source: "search" });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (open && active >= 0 && results[active]) return choose(results[active]);
    if (results[0] && open) return choose(results[0]);
    void run(q);
  }

  async function locate() {
    setLocating(true);
    setMsg(null);
    try {
      const p = await locateOnce();
      setQ("");
      onCenter({ ...p, source: "gps" });
    } catch {
      setMsg(t("home.locateDenied"));
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="relative">
      <form role="search" onSubmit={submit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (!open || results.length === 0) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(results.length - 1, a + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === "Escape") setOpen(false);
            }}
            placeholder={t("home.searchPlaceholder")}
            aria-label={t("home.searchLabel")}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            className={`block w-full rounded-2xl border-0 bg-white ps-11 pe-3 text-base shadow-[var(--shadow-soft)] ring-1 ring-line placeholder:text-muted/80 focus:outline-none focus:ring-2 focus:ring-forest ${compact ? "min-h-12" : "min-h-13"}`}
          />
        </div>
        <button
          type="button"
          onClick={locate}
          disabled={locating}
          aria-label={locating ? t("home.locating") : t("home.locate")}
          title={t("home.locate")}
          className="inline-grid size-12 shrink-0 place-items-center rounded-2xl bg-white text-forest shadow-[var(--shadow-soft)] ring-1 ring-line hover:bg-sage-light disabled:opacity-60"
        >
          <LocateFixed aria-hidden className={`size-5 ${locating ? "animate-pulse" : ""}`} />
        </button>
      </form>
      {open && results.length > 0 && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-[1200] mt-2 overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-line">
          {results.map((p, i) => (
            <li
              key={`${p.label}-${i}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
              className={`cursor-pointer px-4 py-3 text-[15px] ${i === active ? "bg-sage-light" : "hover:bg-paper"}`}
            >
              {p.label}
            </li>
          ))}
        </ul>
      )}
      {msg && (
        <p role="status" className="mt-2 rounded-xl bg-white/95 px-3 py-2 text-sm text-muted shadow-sm">
          {msg}
        </p>
      )}
    </div>
  );
}
