// Dialogues d'action anonymes : aider, reconfirmer, signaler un problème.
// Chaque action passe par Turnstile ; un jeton anonyme est conservé sur l'appareil.
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ABUSE_REASONS, type AbuseReason, type CategoryCode } from "../../supabase/functions/_shared/domain.ts";
import { api, AppError, type PublicReportNeed } from "../lib/api.ts";
import { addAction } from "../lib/storage.ts";
import { CategoryLabel } from "./NeedBits.tsx";
import { Turnstile } from "./Turnstile.tsx";
import { Button, Dialog, Field, inputClass, Notice } from "./ui.tsx";

function useCaptcha() {
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  return { token, setToken, resetKey, reset: () => setResetKey((k) => k + 1) };
}

function errorText(t: (k: string) => string, e: unknown) {
  const code = e instanceof AppError ? e.code : "server_error";
  return t(`errors.${code}`);
}

export function HelpDialog(props: {
  open: boolean;
  onClose: () => void;
  needs: PublicReportNeed[];
  initialNeed: string | null;
  initialMode: "intent" | "done";
  ttlHours: number;
  reportId: string;
  city: string | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const open = props.needs.filter((n) => n.status !== "expired");
  const [needId, setNeedId] = useState<string>(props.initialNeed ?? open[0]?.need_id ?? "");
  const [mode, setMode] = useState<"intent" | "done">(props.initialMode);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const captcha = useCaptcha();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!captcha.token) return setError(t("captcha.error"));
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ intent_id: string; token: string }>(`/needs/${needId}/help`, {
        quantity: qty,
        spontaneous: mode === "done",
        captcha: captcha.token,
      });
      const need = open.find((n) => n.need_id === needId);
      addAction({
        token: r.token, kind: "help", id: r.intent_id, needId, reportId: props.reportId,
        categories: need ? [need.category] : [], city: props.city, createdAt: new Date().toISOString(),
      });
      setDone(mode === "done" ? t("help.successDone") : t("help.successIntent"));
      props.onDone();
    } catch (err) {
      setError(errorText(t, err));
      captcha.reset();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={props.open} onClose={props.onClose} title={t("help.title")}>
      {done ? (
        <div className="space-y-4">
          <Notice tone="success" role="status">{done}</Notice>
          <div className="flex flex-wrap gap-2">
            <Link to="/mes-actions" className="inline-flex min-h-12 items-center rounded-2xl bg-forest px-4 font-semibold text-white">{t("help.goActions")}</Link>
            <Button variant="ghost" onClick={props.onClose}>{t("nav.close")}</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="mb-1 text-[15px] font-semibold">{t("help.which")}</legend>
            {open.map((n) => (
              <label key={n.need_id} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-3 ring-1 ring-inset ${needId === n.need_id ? "bg-sage-light ring-forest" : "bg-white ring-line"}`}>
                <input type="radio" name="need" value={n.need_id} checked={needId === n.need_id} onChange={() => setNeedId(n.need_id)} className="size-5 accent-[#28634F]" />
                <CategoryLabel code={n.category as CategoryCode} />
              </label>
            ))}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-[15px] font-semibold">{t("help.modeLabel")}</legend>
            {(["intent", "done"] as const).map((m) => (
              <label key={m} className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 ring-inset ${mode === m ? "bg-sage-light ring-forest" : "bg-white ring-line"}`}>
                <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} className="mt-1 size-5 accent-[#28634F]" />
                <span>
                  <span className="block font-semibold">{m === "intent" ? t("help.intent") : t("help.spontaneous")}</span>
                  <span className="block text-sm text-muted">
                    {m === "intent" ? t("help.intentHelp", { hours: props.ttlHours }) : t("help.spontaneousHelp")}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <Field label={t("help.quantity")} htmlFor="qty">
            <input id="qty" type="number" inputMode="numeric" min={1} max={50} value={qty}
              onChange={(e) => setQty(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className={`${inputClass} max-w-28`} />
          </Field>

          <p className="text-sm text-muted">{t("help.noProof")}</p>
          <Turnstile onToken={captcha.setToken} resetKey={captcha.resetKey} />
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" block size="lg" disabled={busy || !needId}>{busy ? t("report.sending") : t("help.submit")}</Button>
        </form>
      )}
    </Dialog>
  );
}

export function ReconfirmDialog(props: { open: boolean; onClose: () => void; needs: PublicReportNeed[]; onDone: () => void }) {
  const { t } = useTranslation();
  const live = props.needs.filter((n) => n.status !== "expired");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(live.map((n) => n.need_id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const captcha = useCaptcha();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!captcha.token) throw new AppError("captcha_failed");
      await api("/needs/reconfirm", { need_ids: [...selected], captcha: captcha.token });
      setDone(true);
      props.onDone();
    } catch (err) {
      setError(errorText(t, err));
      captcha.reset();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={props.open} onClose={props.onClose} title={t("need.stillNeeded")}>
      {done ? (
        <div className="space-y-4">
          <Notice tone="success" role="status">{t("need.stillNeededDone")}</Notice>
          <Button variant="ghost" onClick={props.onClose}>{t("nav.close")}</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="sr-only">{t("help.which")}</legend>
            {live.map((n) => (
              <label key={n.need_id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-white px-3 ring-1 ring-inset ring-line">
                <input type="checkbox" checked={selected.has(n.need_id)} className="size-5 accent-[#28634F]"
                  onChange={(e) => {
                    const s = new Set(selected);
                    if (e.target.checked) s.add(n.need_id);
                    else s.delete(n.need_id);
                    setSelected(s);
                  }} />
                <CategoryLabel code={n.category as CategoryCode} />
              </label>
            ))}
          </fieldset>
          <Turnstile onToken={captcha.setToken} resetKey={captcha.resetKey} />
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" block size="lg" disabled={busy || selected.size === 0}>{busy ? t("report.sending") : t("help.submit")}</Button>
        </form>
      )}
    </Dialog>
  );
}

export function AbuseDialog(props: { open: boolean; onClose: () => void; reportId: string; onHidden: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<AbuseReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ hidden: boolean } | null>(null);
  const captcha = useCaptcha();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason) return;
    if (!captcha.token) return setError(t("captcha.error"));
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ hidden: boolean }>("/abuse", { report_id: props.reportId, reason, details: details.trim() || null, captcha: captcha.token });
      setResult(r);
      if (r.hidden) props.onHidden();
    } catch (err) {
      setError(errorText(t, err));
      captcha.reset();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={props.open} onClose={props.onClose} title={t("abuse.title")}>
      {result ? (
        <div className="space-y-4">
          <Notice tone="success" role="status">{result.hidden ? t("abuse.successHidden") : t("abuse.success")}</Notice>
          <Button variant="ghost" onClick={props.onClose}>{t("nav.close")}</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="mb-1 text-[15px] font-semibold">{t("abuse.reasonLabel")}</legend>
            {ABUSE_REASONS.map((r) => (
              <label key={r} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 ring-1 ring-inset ${reason === r ? "bg-sage-light ring-forest" : "bg-white ring-line"}`}>
                <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="size-5 shrink-0 accent-[#28634F]" />
                <span className="text-[15px]">{t(`abuse.${r}`)}</span>
              </label>
            ))}
          </fieldset>
          <Field label={t("abuse.details")} htmlFor="abuse-details">
            <textarea id="abuse-details" maxLength={500} rows={3} value={details} onChange={(e) => setDetails(e.target.value)} className={`${inputClass} py-3`} />
          </Field>
          <Turnstile onToken={captcha.setToken} resetKey={captcha.resetKey} />
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" block size="lg" disabled={busy || !reason}>{busy ? t("report.sending") : t("abuse.submit")}</Button>
        </form>
      )}
    </Dialog>
  );
}
