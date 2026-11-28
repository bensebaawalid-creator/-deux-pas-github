// Statistiques nationales : uniquement des agrégats réels et anonymes.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, Notice, Page, PageHeader, Spinner } from "../components/ui.tsx";
import { AppError, publicApi, type PublicStats } from "../lib/api.ts";
import { dateOnly, integer, relativeTime } from "../lib/format.ts";

export default function StatsPage() {
  const { t, i18n } = useTranslation();
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  useEffect(() => {
    publicApi.stats().then(setStats).catch((e: unknown) => setError(e instanceof AppError ? e : new AppError("server_error")));
  }, []);

  const items = stats
    ? [
        { label: t("stats.meals"), value: stats.meals_declared },
        { label: t("stats.material"), value: stats.material_declared },
        { label: t("stats.confirmed"), value: stats.aids_confirmed },
        { label: t("stats.cities"), value: stats.active_cities },
        { label: t("stats.activeNeeds"), value: stats.active_needs },
      ]
    : [];
  const empty = stats && items.every((i) => i.value === 0);

  return (
    <>
      <PageHeader title={t("stats.title")} />
      <Page className="space-y-4">
        <p className="text-muted">{t("stats.intro")}</p>
        {error && <Notice tone="error">{t(`errors.${error.code}`)}</Notice>}
        {!stats && !error && <Spinner label={t("app.loading")} />}
        {stats && (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {items.map((i) => (
                <Card key={i.label} className="flex flex-col-reverse gap-1">
                  <dt className="text-sm font-medium text-muted">{i.label}</dt>
                  <dd className="font-display text-3xl font-extrabold text-forest">{integer(i.value, i18n.language)}</dd>
                </Card>
              ))}
            </dl>
            {empty && <Notice>{t("stats.start")}</Notice>}
            <p className="text-sm text-muted">{t("stats.defConfirmed")}</p>
            <p className="text-sm text-muted">
              {stats.since && <>{t("stats.since", { date: dateOnly(stats.since, i18n.language) })} · </>}
              {t("stats.updated", { when: relativeTime(stats.generated_at, i18n.language) })}
            </p>
          </>
        )}
      </Page>
    </>
  );
}
