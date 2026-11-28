// Signalement d'un besoin en moins de 30 secondes.
// Obligatoire : zone approximative + au moins un type de besoin. Tout le reste est facultatif.
// La position exacte ne quitte jamais l'appareil : elle est arrondie localement avant l'envoi.
import { Camera, CheckCircle2, ChevronDown, LocateFixed, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { CATEGORY_CODES, type CategoryCode } from "../../supabase/functions/_shared/domain.ts";
import { snapToCell } from "../../supabase/functions/_shared/geo.ts";
import { analyzeText, COMMENT_MAX } from "../../supabase/functions/_shared/moderation.ts";
import { MapView } from "../components/map/MapView.tsx";
import { Turnstile } from "../components/Turnstile.tsx";
import { Button, Field, inputClass, Notice, Page, PageHeader } from "../components/ui.tsx";
import { api, AppError, publicApi } from "../lib/api.ts";
import { CATEGORY_ICON } from "../lib/categories.ts";
import { locateOnce } from "../lib/geocode.ts";
import { preparePhoto, type PreparedPhoto } from "../lib/image.ts";
import { addAction } from "../lib/storage.ts";
import { useAppState } from "../state/AppState.tsx";

interface Result {
  status: "published" | "pending" | "duplicate";
  report_id?: string;
  token?: string;
  photo?: string;
}

export default function ReportPage() {
  const { t } = useTranslation();
  const { center } = useAppState();
  const ids = { cats: useId(), comment: useId(), benef: useId(), phone: useId(), photo: useId() };

  const [cells, setCells] = useState({ consented: 500, anonymous: 1500 });
  const [raw, setRaw] = useState<{ lat: number; lng: number } | null>(null);
  const [reporter, setReporter] = useState<"citizen" | "beneficiary">("citizen");
  const [consent, setConsent] = useState(false);
  const [categories, setCategories] = useState<CategoryCode[]>([]);
  const [beneficiaries, setBeneficiaries] = useState("");
  const [comment, setComment] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneConsent, setPhoneConsent] = useState(false);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState("");
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [locating, setLocating] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    publicApi.config().then((c) => setCells({ consented: c.cell_m_consented, anonymous: c.cell_m_anonymous })).catch(() => {});
  }, []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  const consented = reporter === "beneficiary" || consent;
  const precision = consented ? cells.consented : cells.anonymous;
  const cell = useMemo(() => (raw ? snapToCell(raw.lat, raw.lng, precision) : null), [raw, precision]);
  const analysis = useMemo(() => analyzeText(comment), [comment]);
  const flagText = analysis.flags.map((f) => t(`flags.${f}`)).join(", ");

  async function useMyPosition() {
    setLocating(true);
    try {
      setRaw(await locateOnce());
    } catch {
      setError(t("home.locateDenied"));
    } finally {
      setLocating(false);
    }
  }

  async function onPhoto(file: File | undefined) {
    setPhotoError(null);
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto(null);
    if (!file) return;
    try {
      const p = await preparePhoto(file);
      if (p.faceDetected) {
        URL.revokeObjectURL(p.url);
        setPhotoError(t("report.photoFace"));
        return;
      }
      setPhoto(p);
    } catch (e) {
      setPhotoError((e as Error).message === "photo_too_large" ? t("errors.photo_too_large") : t("report.photoError"));
    }
  }

  function toggle(c: CategoryCode) {
    setCategories((old) => (old.includes(c) ? old.filter((x) => x !== c) : [...old, c]));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (!cell || categories.length === 0 || analysis.blocked) {
      const target = !cell ? "zone-title" : categories.length === 0 ? ids.cats : ids.comment;
      document.getElementById(target)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (phone && !phoneConsent) return setError(t("errors.phone_consent_required"));
    if (!captcha) return setError(t("captcha.error"));
    setBusy(true);
    const data = {
      lat: cell.lat,
      lng: cell.lng,
      categories,
      reporter,
      consent: reporter === "citizen" ? consent : true,
      beneficiaries: beneficiaries ? Number(beneficiaries) : null,
      comment: comment.trim() || null,
      phone: phone.trim() || null,
      phone_consent: phoneConsent,
      website: honeypot,
      captcha,
    };
    try {
      let r: Result;
      if (photo) {
        const form = new FormData();
        form.set("data", JSON.stringify(data));
        form.set("photo", photo.blob, "repere.jpg");
        r = await api<Result>("/reports", form);
      } else {
        r = await api<Result>("/reports", data);
      }
      if (r.token && r.report_id) {
        addAction({ token: r.token, kind: "report", id: r.report_id, reportId: r.report_id, categories, createdAt: new Date().toISOString() });
      }
      setResult(r);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(t(`errors.${err instanceof AppError ? err.code : "server_error"}`));
      setCaptcha(null);
      setCaptchaKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setResult(null);
    setRaw(null);
    setCategories([]);
    setBeneficiaries("");
    setComment("");
    setPhone("");
    setPhoneConsent(false);
    setPhoto(null);
    setSubmitted(false);
    setCaptcha(null);
    setCaptchaKey((k) => k + 1);
  }

  if (result) {
    return (
      <>
        <PageHeader title={t("report.title")} />
        <Page className="space-y-4">
          <div className="animate-rise rounded-[var(--radius-card)] bg-white p-6 text-center shadow-[var(--shadow-soft)]">
            <CheckCircle2 aria-hidden className="mx-auto size-12 text-forest" />
            <h2 className="mt-3 text-2xl font-bold">{t("report.successTitle")}</h2>
            <p role="status" className="mt-2 text-[17px]">
              {result.status === "duplicate" ? t("report.duplicate") : result.status === "pending" ? t("report.pending") : t("report.published")}
            </p>
            {result.photo === "pending_review" && <p className="mt-2 text-sm text-muted">{t("report.photoPending")}</p>}
            {result.token && <p className="mt-3 text-sm text-muted">{t("report.manageHint")}</p>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Link to="/" className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-forest px-4 font-semibold text-white">{t("report.seeMap")}</Link>
            <Button variant="secondary" onClick={reset}>{t("report.another")}</Button>
          </div>
        </Page>
      </>
    );
  }

  const zoneMissing = submitted && !cell;
  const catsMissing = submitted && categories.length === 0;

  return (
    <>
      <PageHeader title={t("report.title")} />
      <Page>
        <p className="mb-5 text-muted">{t("report.subtitle")}</p>
        <form onSubmit={submit} noValidate className="space-y-7">
          {/* 1. Zone */}
          <section aria-labelledby="zone-title" className="space-y-2">
            <h2 id="zone-title" className="text-lg font-bold">1. {t("report.zone")}</h2>
            <p className="text-sm text-muted">{t("report.zoneHelp")}</p>
            <MapView
              className={`h-60 overflow-hidden rounded-[var(--radius-card)] ring-2 ${zoneMissing ? "ring-danger" : "ring-transparent"}`}
              label={t("report.zoneHelp")}
              center={cell ?? center}
              zoom={cell ? 14 : center ? 13 : 6}
              pick={{ point: cell, precisionM: precision, onPick: setRaw }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={useMyPosition} disabled={locating} icon={<LocateFixed aria-hidden className="size-4" />}>
                {locating ? t("home.locating") : t("report.useMyPosition")}
              </Button>
              <p role="status" className={`text-sm ${zoneMissing ? "font-semibold text-danger" : "text-muted"}`}>
                {cell ? t("report.zoneSet", { m: precision }) : zoneMissing ? t("report.zoneMissing") : ""}
              </p>
            </div>
          </section>

          {/* 2. Qui signale */}
          <fieldset className="space-y-2">
            <legend className="mb-2 text-lg font-bold">2. {t("report.who")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(["citizen", "beneficiary"] as const).map((r) => (
                <label key={r} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-4 ring-1 ring-inset ${reporter === r ? "bg-sage-light ring-forest" : "bg-white ring-line"}`}>
                  <input type="radio" name="reporter" checked={reporter === r} onChange={() => setReporter(r)} className="size-5 accent-[#28634F]" />
                  <span className="font-semibold">{t(`report.${r}`)}</span>
                </label>
              ))}
            </div>
            {reporter === "citizen" && (
              <>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 px-1">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="size-5 accent-[#28634F]" />
                  <span>{t("report.consent")}</span>
                </label>
                {!consent && <Notice>{t("report.anonymousNote")}</Notice>}
              </>
            )}
          </fieldset>

          {/* 3. Besoins */}
          <fieldset aria-describedby={ids.cats} className="space-y-2">
            <legend className="mb-1 text-lg font-bold">3. {t("report.categories")}</legend>
            <p id={ids.cats} className={`text-sm ${catsMissing ? "font-semibold text-danger" : "text-muted"}`}>
              {catsMissing ? t("report.categoriesMissing") : t("report.categoriesHelp")}
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CATEGORY_CODES.map((c) => {
                const Icon = CATEGORY_ICON[c];
                const on = categories.includes(c);
                return (
                  <label key={c} className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl px-3 ring-1 ring-inset transition-colors ${on ? "bg-forest text-white ring-forest" : "bg-white ring-line"}`}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(c)} />
                    <Icon aria-hidden className="size-5 shrink-0" />
                    <span className="text-[15px] font-semibold leading-tight">{t(`categories.${c}`)}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* 4. Facultatif */}
          <details className="group rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-soft)]">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between px-4 font-semibold">
              {t("report.more")}
              <ChevronDown aria-hidden className="size-5 transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-5 px-4 pb-5">
              <Field label={t("report.beneficiaries")} htmlFor={ids.benef}>
                <input id={ids.benef} type="number" inputMode="numeric" min={1} max={50} value={beneficiaries}
                  onChange={(e) => setBeneficiaries(e.target.value.replace(/\D/g, "").slice(0, 2))} className={`${inputClass} max-w-28`} />
              </Field>

              <Field label={t("report.comment")} htmlFor={ids.comment} help={t("report.commentHelp")}>
                <textarea id={ids.comment} rows={3} maxLength={COMMENT_MAX} dir="auto" value={comment}
                  onChange={(e) => setComment(e.target.value)} placeholder={t("report.commentPlaceholder")}
                  aria-invalid={analysis.blocked} className={`${inputClass} py-3`} />
                <div className="flex justify-end text-xs text-muted" aria-hidden>
                  {t("report.commentCount", { count: comment.length, max: COMMENT_MAX })}
                </div>
                {analysis.blocked && <Notice tone="error">{t("report.commentBlocked")}</Notice>}
                {!analysis.blocked && analysis.needsReview && <Notice tone="warn" role="status">{t("report.commentReview", { what: flagText })}</Notice>}
              </Field>

              <div className="space-y-2">
                <p className="text-[15px] font-semibold">{t("report.photo")}</p>
                <p className="text-sm text-muted">{t("report.photoHelp")}</p>
                {photo ? (
                  <div className="flex items-center gap-3">
                    <img src={photo.url} alt={t("report.photoAlt")} className="size-24 rounded-xl object-cover" />
                    <Button variant="danger" onClick={() => onPhoto(undefined)} icon={<Trash2 aria-hidden className="size-4" />}>{t("report.photoRemove")}</Button>
                  </div>
                ) : (
                  <label htmlFor={ids.photo} className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl bg-white px-4 font-semibold text-forest ring-1 ring-inset ring-forest/30 hover:bg-sage-light">
                    <Camera aria-hidden className="size-5" /> {t("report.photoAdd")}
                    <input id={ids.photo} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" capture="environment"
                      className="sr-only" onChange={(e) => onPhoto(e.target.files?.[0])} />
                  </label>
                )}
                {photoError && <Notice tone="error">{photoError}</Notice>}
              </div>

              <Field label={t("report.phone")} htmlFor={ids.phone} help={t("report.phoneHelp")}>
                <input id={ids.phone} type="tel" inputMode="tel" autoComplete="off" value={phone} maxLength={20}
                  onChange={(e) => setPhone(e.target.value)} className={`${inputClass} max-w-xs`} />
              </Field>
              {phone.trim() && (
                <label className="flex min-h-12 cursor-pointer items-center gap-3">
                  <input type="checkbox" checked={phoneConsent} onChange={(e) => setPhoneConsent(e.target.checked)} className="size-5 accent-[#28634F]" />
                  <span>{t("report.phoneConsent")}</span>
                </label>
              )}
            </div>
          </details>

          {/* Pot de miel anti-robot (invisible pour les personnes) */}
          <div aria-hidden className="absolute -start-[9999px] h-px w-px overflow-hidden">
            <label>Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} name="website" /></label>
          </div>

          <Turnstile onToken={setCaptcha} resetKey={captchaKey} />
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" size="lg" block disabled={busy || analysis.blocked}>
            {busy ? t("report.sending") : t("report.submit")}
          </Button>
        </form>
      </Page>
    </>
  );
}
