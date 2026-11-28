// « Mes actions » : gestion anonyme des signalements et aides grâce aux jetons
// conservés sur l'appareil. Aucun compte.
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { CategoryCode, NeedStatus } from "../../supabase/functions/_shared/domain.ts";
import { CategoryLabel, StatusChip } from "../components/NeedBits.tsx";
import { Button, Card, Notice, Page, PageHeader, Spinner } from "../components/ui.tsx";
import { api, AppError } from "../lib/api.ts";
import { relativeTime, timeOnly } from "../lib/format.ts";
import { forgetAction, listActions, type StoredAction } from "../lib/storage.ts";

interface ReportStatus {
  type: "report";
  report_id: string;
  moderation: "published" | "pending" | "rejected" | "removed";
  needs: Array<{ need_id: string; category: CategoryCode; status: NeedStatus; expires_at: string; delivered_qty: number }>;
  pending_help: Array<{ intent_id: string; need_id: string; quantity: number }>;
}
interface HelpStatus {
  type: "help";
  intent_id: string;
  need_id: string;
  report_id: string;
  status: "declared" | "delivered" | "cancelled" | "expired";
  quantity: number;
  expires_at: string | null;
  corroborated: boolean;
}
type Status = ReportStatus | HelpStatus | null;

export default function ActionsPage() {
  const { t, i18n } = useTranslation();
  const [actions, setActions] = useState<StoredAction[]>(listActions);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const list = listActions();
    setActions(list);
    if (list.length === 0) return;
    setLoading(true);
    try {
      const r = await api<{ items: Status[] }>("/tokens/status", { tokens: list.map((a) => a.token) });
      const map: Record<string, Status> = {};
      list.forEach((a, i) => (map[a.token] = r.items[i] ?? null));
      setStatuses(map);
      setError(null);
    } catch (e) {
      setError(t(`errors.${e instanceof AppError ? e.code : "server_error"}`));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void refresh();
    const h = () => setActions(listActions());
    window.addEventListener("adp-actions", h);
    return () => window.removeEventListener("adp-actions", h);
  }, [refresh]);

  async function run(fn: () => Promise<unknown>) {
    setFlash(null);
    setError(null);
    try {
      await fn();
      setFlash(t("actions.done"));
      await refresh();
    } catch (e) {
      setError(t(`errors.${e instanceof AppError ? e.code : "server_error"}`));
    }
  }

  const reportAction = (token: string, action: string, extra: Record<string, unknown> = {}) =>
    run(() => api("/reports/action", { token, action, ...extra }));
  const helpAction = (token: string, action: "deliver" | "cancel") => run(() => api("/help/action", { token, action }));

  return (
    <>
      <PageHeader title={t("actions.title")} back={false} />
      <Page className="space-y-4">
        <p className="text-muted">{t("actions.intro")}</p>
        {flash && <Notice tone="success" role="status">{flash}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        {loading && <Spinner label={t("app.loading")} />}
        {actions.length === 0 && <Card><p className="text-muted">{t("actions.empty")}</p></Card>}

        <ul className="space-y-3">
          {actions.map((a) => {
            const s = statuses[a.token];
            return (
              <li key={a.token}>
                <Card className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-sm text-muted">
                    <span className="font-semibold text-ink">{a.kind === "report" ? t("actions.report") : t("actions.help")}</span>
                    <span>{t("actions.created", { when: relativeTime(a.createdAt, i18n.language) })}</span>
                  </div>

                  {s === null && <p className="text-sm text-muted">{t("actions.unavailable")}</p>}

                  {s?.type === "report" && (
                    <>
                      {s.moderation === "pending" && <Notice tone="warn">{t("actions.pendingModeration")}</Notice>}
                      {s.moderation === "removed" || s.moderation === "rejected" ? (
                        <p className="text-sm text-muted">{t("actions.removed")}</p>
                      ) : (
                        <ul className="space-y-2">
                          {s.needs.map((n) => (
                            <li key={n.need_id} className="flex flex-wrap items-center justify-between gap-2">
                              <CategoryLabel code={n.category} />
                              <span className="flex items-center gap-2">
                                <StatusChip status={n.status} />
                                {n.status !== "expired" && n.status !== "delivered" && (
                                  <Button variant="ghost" className="min-h-10" onClick={() => reportAction(a.token, "resolve_need", { need_id: n.need_id })}>
                                    {t("actions.resolve")}
                                  </Button>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {s.pending_help.map((h) => {
                        const need = s.needs.find((n) => n.need_id === h.need_id);
                        return (
                          <div key={h.intent_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sage-light p-3">
                            <span className="text-sm">{t("actions.pendingHelp", { category: need ? t(`categories.${need.category}`) : "", count: h.quantity })}</span>
                            <Button className="min-h-10" onClick={() => reportAction(a.token, "corroborate", { intent_id: h.intent_id })}>{t("actions.corroborate")}</Button>
                          </div>
                        );
                      })}
                      {s.moderation !== "removed" && s.moderation !== "rejected" && (
                        <div className="flex flex-wrap gap-2">
                          <Button variant="secondary" onClick={() => reportAction(a.token, "reconfirm")}>{t("actions.reconfirm")}</Button>
                          <Button variant="danger" onClick={() => { if (window.confirm(t("actions.removeConfirm"))) void reportAction(a.token, "delete"); }}>
                            {t("actions.remove")}
                          </Button>
                          {s.moderation === "published" && (
                            <Link to={`/b/${s.report_id}`} className="inline-flex min-h-12 items-center px-2 font-semibold text-forest underline">{t("need.openDetails")}</Link>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {s?.type === "help" && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {a.categories[0] && <CategoryLabel code={a.categories[0] as CategoryCode} />}
                        <span className="text-sm font-semibold">
                          {s.status === "declared" && s.expires_at && t("actions.statusDeclared", { time: timeOnly(s.expires_at, i18n.language) })}
                          {s.status === "delivered" && (s.corroborated ? t("actions.statusConfirmed") : t("actions.statusDelivered"))}
                          {s.status === "cancelled" && t("actions.statusCancelled")}
                          {s.status === "expired" && t("actions.statusExpired")}
                        </span>
                      </div>
                      {s.status === "declared" && (
                        <div className="flex flex-wrap gap-2">
                          <Button onClick={() => helpAction(a.token, "deliver")}>{t("actions.deliver")}</Button>
                          <Button variant="secondary" onClick={() => helpAction(a.token, "cancel")}>{t("actions.cancel")}</Button>
                        </div>
                      )}
                    </>
                  )}

                  <button type="button" className="text-sm font-semibold text-muted underline" onClick={() => { forgetAction(a.token); void refresh(); }}>
                    {t("actions.forget")}
                  </button>
                </Card>
              </li>
            );
          })}
        </ul>
      </Page>
    </>
  );
}
