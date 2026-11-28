// Détail d'un signalement : besoins indépendants, statuts, dernière confirmation,
// et actions anonymes (aider, reconfirmer, signaler un problème).
import { CheckCheck, Flag, HandHeart, MapPin, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import type { CategoryCode } from "../../supabase/functions/_shared/domain.ts";
import { AbuseDialog, HelpDialog, ReconfirmDialog } from "../components/ActionDialogs.tsx";
import { MapView } from "../components/map/MapView.tsx";
import { CategoryLabel, StatusChip, TrustBadges } from "../components/NeedBits.tsx";
import { Button, Card, Notice, Page, PageHeader, Spinner } from "../components/ui.tsx";
import { AppError, publicApi, type PublicReport } from "../lib/api.ts";
import { dateTime, km, relativeTime } from "../lib/format.ts";
import { groupNeeds } from "../lib/needs.ts";

export default function NeedPage() {
  const { t, i18n } = useTranslation();
  const { reportId = "" } = useParams();
  const [report, setReport] = useState<PublicReport | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "missing" | "error">("loading");
  const [error, setError] = useState<AppError | null>(null);
  const [ttl, setTtl] = useState(3);
  const [dialog, setDialog] = useState<null | { kind: "help"; need: string | null; mode: "intent" | "done" } | { kind: "reconfirm" } | { kind: "abuse" }>(null);

  const load = useCallback(() => {
    publicApi
      .report(reportId)
      .then((r) => {
        setReport(r);
        setState(r ? "ok" : "missing");
      })
      .catch((e: unknown) => {
        setError(e instanceof AppError ? e : new AppError("server_error"));
        setState("error");
      });
  }, [reportId]);

  useEffect(() => {
    load();
    publicApi.config().then((c) => setTtl(c.help_intent_ttl_hours)).catch(() => {});
  }, [load]);

  if (state === "loading") return (<><PageHeader title={t("need.title")} /><Page><Spinner label={t("app.loading")} /></Page></>);
  if (state === "error") return (<><PageHeader title={t("need.title")} /><Page><Notice tone="error">{t(`errors.${error?.code ?? "server_error"}`)}</Notice></Page></>);
  if (state === "missing" || !report) return (<><PageHeader title={t("need.title")} /><Page><Notice>{t("need.notFound")}</Notice></Page></>);

  const live = report.needs.filter((n) => n.status !== "expired");
  const lastConfirmed = report.needs.reduce((a, n) => (n.last_confirmed_at > a ? n.last_confirmed_at : a), report.created_at);
  const group = groupNeeds(report.needs.map((n) => ({ ...report, ...n, report_id: report.report_id, distance_km: 0, created_at: report.created_at })), "distance");

  return (
    <>
      <PageHeader title={report.city_name ?? t("need.title")} />
      <Page className="space-y-4">
        <MapView
          className="h-48 overflow-hidden rounded-[var(--radius-card)] sm:h-64"
          label={t("need.zone", { km: km(report.precision_m / 1000, i18n.language) })}
          center={{ lat: report.cell_lat, lng: report.cell_lng }}
          zoom={report.precision_m >= 1500 ? 13 : 14}
          groups={group}
        />
        <p className="flex items-start gap-2 text-sm text-muted">
          <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-forest" />
          <span>{t("need.zone", { km: km(report.precision_m / 1000, i18n.language) })}. {t("need.privacy")}</span>
        </p>

        <TrustBadges {...report} />
        {report.is_demo && <Notice tone="warn">{t("need.demoNote")}</Notice>}

        <Card>
          <ul className="divide-y divide-line">
            {report.needs.map((n) => (
              <li key={n.need_id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-3">
                  <CategoryLabel code={n.category as CategoryCode} />
                  <StatusChip status={n.status} />
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                  <span>
                    {t("need.lastConfirmed", { when: relativeTime(n.last_confirmed_at, i18n.language) })}{" "}
                    <span className="whitespace-nowrap">({dateTime(n.last_confirmed_at, i18n.language)})</span>
                  </span>
                  <span>{t("need.expires", { when: relativeTime(n.expires_at, i18n.language) })}</span>
                  {n.planned_qty > 0 && <span>{t("need.plannedQty", { count: n.planned_qty })}</span>}
                  {n.delivered_qty > 0 && <span>{t("need.deliveredQty", { count: n.delivered_qty })}</span>}
                </div>
                {n.status !== "delivered" && (
                  <Button variant="secondary" className="mt-1" onClick={() => setDialog({ kind: "help", need: n.need_id, mode: "intent" })} icon={<HandHeart aria-hidden className="size-4" />}>
                    {t("need.iHelp")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>

        {(report.beneficiaries || report.comment) && (
          <Card className="space-y-2">
            {report.beneficiaries && (
              <p className="inline-flex items-center gap-2"><Users aria-hidden className="size-4 text-forest" />{t("need.people", { count: report.beneficiaries })}</p>
            )}
            {report.comment && (
              <div>
                <p className="text-sm font-semibold text-muted">{t("need.comment")}</p>
                <p dir="auto">{report.comment}</p>
              </div>
            )}
          </Card>
        )}

        <p className="text-sm text-muted">{t("need.lastConfirmed", { when: dateTime(lastConfirmed, i18n.language) })}</p>

        <div className="grid gap-2 sm:grid-cols-2">
          {live.length > 0 && (
            <Button size="lg" onClick={() => setDialog({ kind: "help", need: null, mode: "intent" })} icon={<HandHeart aria-hidden className="size-5" />}>
              {t("need.iHelp")}
            </Button>
          )}
          {live.length > 0 && (
            <Button size="lg" variant="secondary" onClick={() => setDialog({ kind: "help", need: null, mode: "done" })}>
              {t("need.iHelped")}
            </Button>
          )}
          <Button variant="ghost" onClick={() => setDialog({ kind: "reconfirm" })} icon={<CheckCheck aria-hidden className="size-4" />}>
            {t("need.stillNeeded")}
          </Button>
          <Button variant="ghost" onClick={() => setDialog({ kind: "abuse" })} icon={<Flag aria-hidden className="size-4" />}>
            {t("need.reportProblem")}
          </Button>
        </div>
      </Page>

      {dialog?.kind === "help" && (
        <HelpDialog open onClose={() => setDialog(null)} needs={live} initialNeed={dialog.need} initialMode={dialog.mode}
          ttlHours={ttl} reportId={report.report_id} city={report.city_name} onDone={load} />
      )}
      {dialog?.kind === "reconfirm" && <ReconfirmDialog open onClose={() => setDialog(null)} needs={live} onDone={load} />}
      {dialog?.kind === "abuse" && (
        <AbuseDialog open reportId={report.report_id} onHidden={() => {}} onClose={() => { setDialog(null); load(); }} />
      )}
    </>
  );
}
