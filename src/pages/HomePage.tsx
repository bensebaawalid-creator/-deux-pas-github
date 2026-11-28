// Accueil : carte + besoins à proximité. Deux actions principales seulement :
// « Trouver où aider » et « Signaler un besoin ».
import { BarChart3, HandHeart, List, Map as MapIcon, Megaphone, Phone, RefreshCw, Settings } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { CATEGORY_CODES, type CategoryCode } from "../../supabase/functions/_shared/domain.ts";
import { MapView } from "../components/map/MapView.tsx";
import { Logo } from "../components/Logo.tsx";
import { NeedCard } from "../components/NeedCard.tsx";
import { SearchBox } from "../components/SearchBox.tsx";
import { Button, Notice, Spinner } from "../components/ui.tsx";
import { CATEGORY_ICON } from "../lib/categories.ts";
import { RADII_KM } from "../lib/config.ts";
import { dateTime } from "../lib/format.ts";
import { locateOnce } from "../lib/geocode.ts";
import { groupNeeds, useNeeds } from "../lib/needs.ts";
import { useAppState } from "../state/AppState.tsx";

function HeaderLinks() {
  const { t } = useTranslation();
  const cls = "inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white/95 px-3 text-sm font-semibold text-forest shadow-[var(--shadow-soft)] hover:bg-sage-light";
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Link to="/urgences" className={`${cls} px-2.5 sm:px-3`}>
        <Phone aria-hidden className="size-4" />
        <span className="text-[13px] sm:text-sm">{t("nav.emergency")}</span>
      </Link>
      <Link to="/statistiques" className={`${cls} px-2.5`} aria-label={t("nav.stats")} title={t("nav.stats")}>
        <BarChart3 aria-hidden className="size-5" />
      </Link>
      <Link to="/parametres" className={`${cls} px-2.5`} aria-label={t("nav.settings")} title={t("nav.settings")}>
        <Settings aria-hidden className="size-5" />
      </Link>
    </div>
  );
}

export function HomePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { center, setCenter, prefs, setPrefs } = useAppState();
  const [moved, setMoved] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState(false);
  const { needs, loading, error, offlineSince, reload } = useNeeds(center, prefs.radiusKm, prefs.categories);
  const groups = useMemo(() => groupNeeds(needs, prefs.sort), [needs, prefs.sort]);

  async function findWhereToHelp() {
    setLocating(true);
    setLocateError(false);
    try {
      const p = await locateOnce();
      setCenter({ ...p, source: "gps" });
    } catch {
      setLocateError(true);
      document.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    } finally {
      setLocating(false);
    }
  }

  function toggleCategory(c: CategoryCode) {
    const set = new Set(prefs.categories);
    if (set.has(c)) set.delete(c);
    else set.add(c);
    setPrefs({ categories: [...set] });
  }

  const listMode = prefs.view === "list";

  const panel = (
    <div className="space-y-4">
      {!center && (
        <section aria-labelledby="home-intro" className="space-y-4">
          <div className="hidden lg:block">
            <Logo showSlogan />
          </div>
          <p id="home-intro" className="text-[17px] leading-relaxed text-ink">
            <span className="block font-display text-2xl font-extrabold text-forest lg:hidden">{t("app.slogan")}</span>
            <span className="mt-1 block text-muted">{t("home.intro")}</span>
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <Button size="lg" onClick={findWhereToHelp} disabled={locating} icon={<HandHeart aria-hidden className="size-5" />}>
              {locating ? t("home.locating") : t("home.findHelp")}
            </Button>
            <Button size="lg" variant="secondary" onClick={() => navigate("/signaler")} icon={<Megaphone aria-hidden className="size-5" />}>
              {t("home.report")}
            </Button>
          </div>
          {locateError && <Notice tone="warn" role="status">{t("home.locateDenied")}</Notice>}
          <p className="text-sm text-muted">{t("home.chooseArea")}</p>
        </section>
      )}

      {center && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="me-auto text-lg font-bold">{t("home.nearby")}</h2>
            <label className="sr-only" htmlFor="radius">{t("home.radius")}</label>
            <select
              id="radius"
              value={prefs.radiusKm}
              onChange={(e) => setPrefs({ radiusKm: Number(e.target.value) })}
              className="min-h-11 rounded-xl border border-line bg-white px-3 text-sm font-semibold"
            >
              {RADII_KM.map((r) => (
                <option key={r} value={r}>{t("home.radius")} · {t("app.km", { km: r })}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="sort">{t("home.sortLabel")}</label>
            <select
              id="sort"
              value={prefs.sort}
              onChange={(e) => setPrefs({ sort: e.target.value as "distance" | "recent" })}
              className="min-h-11 rounded-xl border border-line bg-white px-3 text-sm font-semibold"
            >
              <option value="distance">{t("home.sortDistance")}</option>
              <option value="recent">{t("home.sortRecent")}</option>
            </select>
          </div>

          <div role="group" aria-label={t("home.filters")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            <button
              type="button"
              aria-pressed={prefs.categories.length === 0}
              onClick={() => setPrefs({ categories: [] })}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ring-1 ring-inset ${prefs.categories.length === 0 ? "bg-forest text-white ring-forest" : "bg-white text-ink ring-line"}`}
            >
              {t("home.all")}
            </button>
            {CATEGORY_CODES.map((c) => {
              const Icon = CATEGORY_ICON[c];
              const on = prefs.categories.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleCategory(c)}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold ring-1 ring-inset ${on ? "bg-forest text-white ring-forest" : "bg-white text-ink ring-line"}`}
                >
                  <Icon aria-hidden className="size-4" />
                  {t(`categories.${c}`)}
                </button>
              );
            })}
          </div>

          {offlineSince && <Notice tone="warn" role="status">{t("home.offline", { time: dateTime(offlineSince, i18n.language) })}</Notice>}
          {error && (
            <Notice tone="error">
              <span className="block">{t(`errors.${error.code}`, { defaultValue: t("home.loadError") })}</span>
              <button type="button" onClick={reload} className="mt-2 inline-flex items-center gap-1 font-semibold underline">
                <RefreshCw aria-hidden className="size-4" /> {t("home.retry")}
              </button>
            </Notice>
          )}
          <p role="status" aria-live="polite" className="text-sm text-muted">
            {loading ? <Spinner label={t("app.loading")} /> : !error && t("home.count", { count: needs.length })}
          </p>

          {!loading && !error && groups.length === 0 && (
            <div className="rounded-[var(--radius-card)] bg-white p-5 text-center shadow-[var(--shadow-soft)]">
              <p className="font-semibold">{t("home.emptyArea")}</p>
              <p className="mt-1 text-sm text-muted">{t("home.emptyHint")}</p>
              <Button className="mt-4" variant="secondary" onClick={() => navigate("/signaler")}>{t("home.report")}</Button>
            </div>
          )}
          <ul className="space-y-3" aria-label={t("home.nearby")}>
            {groups.map((g) => <NeedCard key={g.report_id} group={g} />)}
          </ul>
        </>
      )}
    </div>
  );

  return (
    <div className="relative h-dvh overflow-hidden lg:grid lg:grid-cols-[minmax(380px,440px)_1fr]">
      {/* Panneau latéral (ordinateur) */}
      <aside className="hidden h-dvh overflow-y-auto border-e border-line bg-paper p-5 lg:block">
        <div className="mb-4 flex items-center justify-between gap-2">
          {center ? <Logo /> : <span />}
          <HeaderLinks />
        </div>
        <div className="mb-4"><SearchBox onCenter={setCenter} /></div>
        {panel}
      </aside>

      {/* Carte */}
      <div className={`absolute inset-0 lg:relative ${listMode ? "invisible lg:visible" : ""}`}>
        <MapView
          className="adp-home-map h-full w-full"
          label={t("home.mapLabel")}
          center={center}
          radiusKm={center ? prefs.radiusKm : undefined}
          groups={groups}
          onSelect={(id) => navigate(`/b/${id}`)}
          onMoved={(c) => center && setMoved(c)}
        />
        {moved && center && (
          <div className="pointer-events-none absolute inset-x-0 top-36 z-[1000] flex justify-center lg:top-4">
            <Button
              className="pointer-events-auto shadow-lg"
              variant="secondary"
              onClick={() => {
                setCenter({ ...moved, source: "map" });
                setMoved(null);
              }}
              icon={<RefreshCw aria-hidden className="size-4" />}
            >
              {t("home.recenter")}
            </Button>
          </div>
        )}
      </div>

      {/* Mobile : barre supérieure flottante */}
      <div className="absolute inset-x-0 top-0 z-[1000] space-y-2 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-2xl bg-white/95 px-2 py-1.5 shadow-[var(--shadow-soft)]"><Logo /></span>
          <HeaderLinks />
        </div>
        <SearchBox onCenter={setCenter} compact />
        {center && (
          <div className="flex justify-end">
            <div role="group" aria-label={t("home.viewLabel")} className="inline-flex rounded-xl bg-white p-1 shadow-[var(--shadow-soft)]">
              <button type="button" aria-pressed={!listMode} onClick={() => setPrefs({ view: "map" })} className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${!listMode ? "bg-forest text-white" : "text-forest"}`}>
                <MapIcon aria-hidden className="size-4" /> {t("home.viewMap")}
              </button>
              <button type="button" aria-pressed={listMode} onClick={() => setPrefs({ view: "list" })} className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${listMode ? "bg-forest text-white" : "text-forest"}`}>
                <List aria-hidden className="size-4" /> {t("home.viewList")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile : panneau inférieur (ou liste plein écran) */}
      <section
        aria-label={t("home.nearby")}
        className={`absolute inset-x-0 z-[1000] overflow-y-auto bg-paper px-4 pt-4 lg:hidden ${
          listMode && center
            ? "bottom-0 top-[calc(env(safe-area-inset-top)+11.5rem)] pb-28"
            : "bottom-0 max-h-[46dvh] rounded-t-[1.75rem] pb-28 shadow-[0_-8px_30px_rgb(32_53_44/0.14)]"
        }`}
      >
        {!listMode && <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />}
        {panel}
      </section>
    </div>
  );
}
