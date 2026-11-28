// Espace associatif minimaliste : compte, vérification manuelle, publication et
// confirmation de besoins, vérification des alertes anonymes, signalement d'obsolescence.
// Pas de gestion de maraudes, pas de messagerie, pas de collecte financière.
import type { Session } from "@supabase/supabase-js";
import { BadgeCheck, Eye, LogOut } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { CATEGORY_CODES, type CategoryCode } from "../../supabase/functions/_shared/domain.ts";
import { snapToCell } from "../../supabase/functions/_shared/geo.ts";
import { analyzeText } from "../../supabase/functions/_shared/moderation.ts";
import { MapView } from "../components/map/MapView.tsx";
import { CategoryLabel, StatusChip } from "../components/NeedBits.tsx";
import { SearchBox } from "../components/SearchBox.tsx";
import { Button, Card, Field, inputClass, Notice, Page, PageHeader, Spinner } from "../components/ui.tsx";
import { publicApi, type PublicNeed } from "../lib/api.ts";
import { isConfigured } from "../lib/config.ts";
import { relativeTime } from "../lib/format.ts";
import { authedRpc, getSupabase, signedPhotoUrl } from "../lib/supabase.ts";
import { useAppState } from "../state/AppState.tsx";

interface Association {
  id: string;
  name: string;
  status: "pending" | "verified" | "rejected" | "suspended";
  city: string | null;
}
interface Dashboard {
  to_verify: Array<{ report_id: string; city_name: string | null; created_at: string; comment: string | null; has_photo: boolean; has_contact: boolean; categories: CategoryCode[] }>;
  recent_help: Array<{ intent_id: string; category: CategoryCode; quantity: number; delivered_at: string; city_name: string | null }>;
}

function useErr() {
  const { t } = useTranslation();
  return (e: unknown) => {
    const m = (e as Error)?.message ?? "server_error";
    return t(`errors.${m}`, { defaultValue: m });
  };
}

function AuthForms() {
  const { t } = useTranslation();
  const err = useErr();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const sb = await getSupabase();
      if (mode === "login") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/association` } });
        if (error) throw error;
        setMsg({ tone: "success", text: t("association.checkEmail") });
      }
    } catch (e2) {
      setMsg({ tone: "error", text: err(e2) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4">
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-paper p-1">
        {(["login", "signup"] as const).map((m) => (
          <button key={m} role="tab" type="button" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`min-h-11 rounded-lg text-sm font-semibold ${mode === m ? "bg-white text-forest shadow-sm" : "text-muted"}`}>
            {m === "login" ? t("association.login") : t("association.signup")}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t("association.email")} htmlFor="a-email">
          <input id="a-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("association.password")} htmlFor="a-pass" help={mode === "signup" ? t("association.passwordHelp") : undefined}>
          <input id="a-pass" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "signup" ? 12 : undefined}
            value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
        </Field>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <Button type="submit" block disabled={busy}>{mode === "login" ? t("association.login") : t("association.signup")}</Button>
      </form>
    </Card>
  );
}

function RegisterForm({ email, onDone }: { email: string; onDone: () => void }) {
  const { t } = useTranslation();
  const err = useErr();
  const [f, setF] = useState({ name: "", rna: "", city: "", email, website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authedRpc("assoc_register", { p_name: f.name, p_rna: f.rna || null, p_city: f.city || null, p_email: f.email, p_website: f.website || null });
      onDone();
    } catch (e2) {
      setError(err(e2));
    } finally {
      setBusy(false);
    }
  }
  const input = (k: keyof typeof f, label: string, type = "text", required = false) => (
    <Field label={label} htmlFor={`r-${k}`}>
      <input id={`r-${k}`} type={type} required={required} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={inputClass} />
    </Field>
  );
  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <h2 className="text-lg font-bold">{t("association.profile")}</h2>
        {input("name", t("association.name"), "text", true)}
        {input("rna", t("association.rna"))}
        {input("city", t("association.city"))}
        {input("email", t("association.contact"), "email", true)}
        {input("website", t("association.website"), "url")}
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" block disabled={busy}>{t("association.register")}</Button>
      </form>
    </Card>
  );
}

function PublishForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const err = useErr();
  const { center } = useAppState();
  const [raw, setRaw] = useState<{ lat: number; lng: number } | null>(null);
  const [cats, setCats] = useState<CategoryCode[]>([]);
  const [consent, setConsent] = useState(true);
  const [benef, setBenef] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success" | "warn"; text: string } | null>(null);
  const precision = consent ? 500 : 1500;
  const cell = useMemo(() => (raw ? snapToCell(raw.lat, raw.lng, precision) : null), [raw, precision]);
  const analysis = analyzeText(comment);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!cell || cats.length === 0 || analysis.blocked) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await authedRpc<{ status: string }>("assoc_create_report", {
        p: { lat: cell.lat, lng: cell.lng, categories: cats, consent, beneficiaries: benef ? Number(benef) : null, comment: comment.trim() || null },
      });
      setMsg({ tone: "success", text: r.status === "duplicate" ? t("report.duplicate") : r.status === "pending" ? t("report.pending") : t("report.published") });
      setCats([]);
      setComment("");
      onDone();
    } catch (e2) {
      setMsg({ tone: "error", text: err(e2) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <MapView className="h-56 overflow-hidden rounded-2xl" label={t("report.zoneHelp")} center={cell ?? center} zoom={cell ? 14 : 13}
        pick={{ point: cell, precisionM: precision, onPick: setRaw }} />
      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="size-5 accent-[#28634F]" />
        {t("report.consent")}
      </label>
      <div className="grid grid-cols-2 gap-2">
        {CATEGORY_CODES.map((c) => (
          <label key={c} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl px-3 ring-1 ring-inset ${cats.includes(c) ? "bg-sage-light ring-forest" : "bg-white ring-line"}`}>
            <input type="checkbox" checked={cats.includes(c)} onChange={() => setCats(cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])} className="size-5 accent-[#28634F]" />
            <span className="text-sm font-semibold">{t(`categories.${c}`)}</span>
          </label>
        ))}
      </div>
      <Field label={t("report.beneficiaries")} htmlFor="p-benef">
        <input id="p-benef" type="number" min={1} max={50} value={benef} onChange={(e) => setBenef(e.target.value)} className={`${inputClass} max-w-28`} />
      </Field>
      <Field label={t("report.comment")} htmlFor="p-comment" help={t("report.commentHelp")}>
        <textarea id="p-comment" maxLength={280} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} className={`${inputClass} py-3`} />
      </Field>
      {analysis.blocked && <Notice tone="error">{t("report.commentBlocked")}</Notice>}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Button type="submit" disabled={busy || !cell || cats.length === 0 || analysis.blocked}>{t("association.publish")}</Button>
    </form>
  );
}

function VerifiedDashboard() {
  const { t, i18n } = useTranslation();
  const err = useErr();
  const { center, setCenter } = useAppState();
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [nearby, setNearby] = useState<PublicNeed[]>([]);
  const [priv, setPriv] = useState<Record<string, { phone: string | null; photo: string | null }>>({});
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!center) return;
    try {
      setDash(await authedRpc<Dashboard>("assoc_dashboard", { p_lat: center.lat, p_lng: center.lng, p_radius_km: 10 }));
      setNearby(await publicApi.needs(center.lat, center.lng, 10, null));
    } catch (e) {
      setMsg({ tone: "error", text: err(e) });
    }
  }, [center?.lat, center?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => void load(), [load]);

  async function act(fn: string, args: Record<string, unknown>) {
    setMsg(null);
    try {
      await authedRpc(fn, args);
      setMsg({ tone: "success", text: t("association.done") });
      await load();
    } catch (e) {
      setMsg({ tone: "error", text: err(e) });
    }
  }

  async function showPrivate(id: string) {
    try {
      const p = await authedRpc<{ phone: string | null; photo_path: string | null }>("assoc_report_private", { p_report: id });
      const photo = p.photo_path ? await signedPhotoUrl(p.photo_path) : null;
      setPriv((x) => ({ ...x, [id]: { phone: p.phone, photo } }));
    } catch (e) {
      setMsg({ tone: "error", text: err(e) });
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">{t("association.dashboard")}</h2>
      <SearchBox onCenter={setCenter} />
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
      {center && !dash && <Spinner label={t("app.loading")} />}

      {dash && (
        <>
          <Card className="space-y-3">
            <h3 className="font-bold">{t("association.toVerify")}</h3>
            {dash.to_verify.length === 0 && <p className="text-sm text-muted">{t("association.toVerifyEmpty")}</p>}
            <ul className="space-y-3">
              {dash.to_verify.map((r) => (
                <li key={r.report_id} className="space-y-2 rounded-xl bg-paper p-3">
                  <p className="text-sm font-semibold">{r.city_name ?? t("home.zoneOf")} · {relativeTime(r.created_at, i18n.language)}</p>
                  <p className="text-sm">{(r.categories ?? []).map((c) => t(`categories.${c}`)).join(", ")}</p>
                  {r.comment && <p className="text-sm text-muted" dir="auto">{r.comment}</p>}
                  {priv[r.report_id] && (
                    <div className="space-y-2 rounded-lg bg-white p-2 text-sm">
                      <p className="text-xs text-muted">{t("association.privateLogged")}</p>
                      {priv[r.report_id]!.phone && <p>{t("association.phone")} : <a className="font-semibold text-forest underline" href={`tel:${priv[r.report_id]!.phone}`}>{priv[r.report_id]!.phone}</a></p>}
                      {priv[r.report_id]!.photo && <img src={priv[r.report_id]!.photo!} alt={t("association.photo")} className="max-h-48 rounded-lg" />}
                      {!priv[r.report_id]!.phone && !priv[r.report_id]!.photo && <p>{t("association.noPrivate")}</p>}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button className="min-h-10" onClick={() => act("assoc_verify_report", { p_report: r.report_id })} icon={<BadgeCheck aria-hidden className="size-4" />}>{t("association.verify")}</Button>
                    {(r.has_contact || r.has_photo) && !priv[r.report_id] && (
                      <Button className="min-h-10" variant="secondary" onClick={() => showPrivate(r.report_id)} icon={<Eye aria-hidden className="size-4" />}>{t("association.showPrivate")}</Button>
                    )}
                    <Button className="min-h-10" variant="ghost" onClick={() => act("assoc_flag", { p_report: r.report_id, p_reason: "obsolete", p_details: null })}>{t("association.flag")}</Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="space-y-3">
            <h3 className="font-bold">{t("association.recentHelp")}</h3>
            {dash.recent_help.length === 0 && <p className="text-sm text-muted">{t("association.recentHelpEmpty")}</p>}
            <ul className="space-y-2">
              {dash.recent_help.map((h) => (
                <li key={h.intent_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper p-3">
                  <span className="text-sm">{t(`categories.${h.category}`)} ({h.quantity}) · {h.city_name ?? ""} · {relativeTime(h.delivered_at, i18n.language)}</span>
                  <Button className="min-h-10" variant="secondary" onClick={() => act("assoc_corroborate", { p_intent: h.intent_id })}>{t("association.confirmHelp")}</Button>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="space-y-3">
            <h3 className="font-bold">{t("association.nearbyNeeds")}</h3>
            {nearby.length === 0 && <p className="text-sm text-muted">{t("home.emptyArea")}</p>}
            <ul className="space-y-2">
              {nearby.map((n) => (
                <li key={n.need_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper p-3">
                  <CategoryLabel code={n.category} className="text-sm" />
                  <span className="flex items-center gap-2">
                    <StatusChip status={n.status} />
                    <Button className="min-h-10" variant="secondary" onClick={() => act("assoc_confirm_need", { p_need: n.need_id })}>{t("association.confirmNeed")}</Button>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <Card className="space-y-3">
        <h3 className="font-bold">{t("association.publish")}</h3>
        <PublishForm onDone={() => void load()} />
      </Card>
    </div>
  );
}

export default function AssociationPage() {
  const { t } = useTranslation();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [assoc, setAssoc] = useState<Association | null | undefined>(undefined);

  useEffect(() => {
    if (!isConfigured) return;
    let unsub: (() => void) | undefined;
    void getSupabase().then((sb) => {
      void sb.auth.getSession().then(({ data }) => setSession(data.session));
      unsub = sb.auth.onAuthStateChange((_e, s) => setSession(s)).data.subscription.unsubscribe;
    });
    return () => unsub?.();
  }, []);

  const loadAssoc = useCallback(() => {
    authedRpc<Association | null>("assoc_me").then(setAssoc).catch(() => setAssoc(null));
  }, []);
  useEffect(() => {
    if (session) loadAssoc();
    else setAssoc(undefined);
  }, [session, loadAssoc]);

  async function logout() {
    const sb = await getSupabase();
    await sb.auth.signOut();
  }

  return (
    <>
      <PageHeader title={t("association.title")}>
        {session && (
          <button type="button" onClick={logout} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-forest hover:bg-sage-light">
            <LogOut aria-hidden className="size-4" /> {t("association.logout")}
          </button>
        )}
      </PageHeader>
      <Page className="space-y-4">
        <p className="text-muted">{t("association.intro")}</p>
        {!isConfigured && <Notice tone="warn">{t("association.notConfigured")}</Notice>}
        {isConfigured && session === undefined && <Spinner label={t("app.loading")} />}
        {isConfigured && session === null && <AuthForms />}
        {session && assoc === undefined && <Spinner label={t("app.loading")} />}
        {session && assoc === null && <RegisterForm email={session.user.email ?? ""} onDone={loadAssoc} />}
        {assoc && (
          <Card className="flex items-center justify-between gap-3">
            <div>
              <p className="font-bold">{assoc.name}</p>
              {assoc.city && <p className="text-sm text-muted">{assoc.city}</p>}
            </div>
            {assoc.status === "verified" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sage-light px-3 py-1 text-sm font-semibold text-forest-dark">
                <BadgeCheck aria-hidden className="size-4" /> {t("association.verified")}
              </span>
            )}
          </Card>
        )}
        {assoc?.status === "pending" && <Notice>{t("association.pending")}</Notice>}
        {assoc?.status === "rejected" && <Notice tone="warn">{t("association.rejected")}</Notice>}
        {assoc?.status === "suspended" && <Notice tone="error">{t("association.suspended")}</Notice>}
        {assoc?.status === "verified" && <VerifiedDashboard />}
      </Page>
    </>
  );
}
