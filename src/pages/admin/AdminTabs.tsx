// Onglets de l'administration. Chaque appel est contrôlé en base (rôle + aal2)
// et journalisé côté serveur.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button, Card, inputClass, Notice, Spinner } from "../../components/ui.tsx";
import { authedRpc, signedPhotoUrl } from "../../lib/supabase.ts";

const CAT_FR: Record<string, string> = {
  meal: "Repas", water: "Eau et boissons", clothes: "Vêtements", shoes: "Chaussures",
  blankets: "Couvertures", hygiene: "Produits d'hygiène", other: "Autres besoins matériels",
};
const FLAG_FR: Record<string, string> = {
  phone: "téléphone", email: "e-mail", url: "lien", address: "adresse", name: "nom",
  medical: "santé", forbidden: "propos inappropriés", abuse: "signalement d'abus",
};
const REASON_FR: Record<string, string> = {
  identifying: "Permet d'identifier ou localiser une personne", personal_data: "Données personnelles",
  removal_request: "Demande de retrait de la personne concernée", obsolete: "Obsolète", abusive: "Abusif ou faux", other: "Autre",
};
const fmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("fr-FR") : "—");
const bytes = (n: number | null | undefined) => (n == null ? "—" : n > 1e9 ? `${(n / 1e9).toFixed(2)} Go` : `${(n / 1e6).toFixed(1)} Mo`);

function useRpc<T>(fn: string, args: Record<string, unknown> = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(args);
  const load = useCallback(() => {
    setError(null);
    authedRpc<T>(fn, JSON.parse(key)).then(setData).catch((e: Error) => setError(e.message));
  }, [fn, key]);
  useEffect(load, [load]);
  return { data, error, load };
}

function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        {actions}
      </div>
      {children}
    </Card>
  );
}

function useAction(onDone: () => void) {
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const run = async (fn: string, args: Record<string, unknown>) => {
    setMsg(null);
    try {
      await authedRpc(fn, args);
      setMsg({ tone: "success", text: "Action enregistrée." });
      onDone();
    } catch (e) {
      setMsg({ tone: "error", text: `Erreur : ${(e as Error).message}` });
    }
  };
  return { msg, run };
}

// ---------------------------------------------------------------------------
interface QueueReport {
  id: string; created_at: string; source: string; consent: boolean; city_name: string | null; comment: string | null;
  moderation_flags: string[]; photo_status: string; beneficiaries: number | null; is_demo: boolean; categories: string[]; open_abuse: number;
}
interface QueuePhoto { id: string; created_at: string; photo_path: string; city_name: string | null }

function PhotoPreview({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  return url ? (
    <img src={url} alt="Photo du repère à valider" className="max-h-64 rounded-xl" />
  ) : (
    <Button variant="secondary" className="min-h-10" onClick={() => signedPhotoUrl(path).then(setUrl)}>Afficher la photo</Button>
  );
}

function ReportDetail({ id, isAdmin }: { id: string; isAdmin: boolean }) {
  const { data, error } = useRpc<{ report: Record<string, unknown>; phone: string | null; has_contact: boolean; abuse: unknown[] | null }>("admin_report", { p_report: id });
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!data) return <Spinner label="Chargement…" />;
  return (
    <div className="space-y-1 rounded-xl bg-paper p-3 text-sm">
      <p>Maille : {String(data.report.cell_lat)}, {String(data.report.cell_lng)} (±{String(data.report.precision_m)} m)</p>
      <p>Contact privé : {data.has_contact ? (isAdmin ? data.phone : "oui (visible par un administrateur)") : "non"}</p>
      {data.abuse && <p>Signalements d'abus : {data.abuse.length}</p>}
      <p className="text-xs text-muted">Consultation journalisée.</p>
    </div>
  );
}

export function ModerationTab({ isAdmin }: { isAdmin: boolean }) {
  const { data, error, load } = useRpc<{ reports: QueueReport[]; photos: QueuePhoto[] }>("admin_queue", { p_limit: 100 });
  const { msg, run } = useAction(load);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
      <Section title={`File de modération (${data?.reports.length ?? "…"})`} actions={<Button variant="ghost" onClick={load}>Actualiser</Button>}>
        {error && <Notice tone="error">{error}</Notice>}
        {!data && !error && <Spinner label="Chargement…" />}
        {data?.reports.length === 0 && <p className="text-muted">Aucun signalement en attente.</p>}
        <ul className="space-y-3">
          {data?.reports.map((r) => (
            <li key={r.id} className="space-y-2 rounded-xl ring-1 ring-line p-3">
              <div className="flex flex-wrap gap-2 text-sm">
                <strong>{r.city_name ?? "Commune inconnue"}</strong>
                <span className="text-muted">{fmt(r.created_at)}</span>
                <span className="text-muted">source : {r.source}{r.consent ? ", avec accord" : ", sans accord"}</span>
                {r.is_demo && <span className="rounded bg-amber-light px-1">démo</span>}
              </div>
              <p className="text-sm">{(r.categories ?? []).map((c) => CAT_FR[c] ?? c).join(", ")}{r.beneficiaries ? ` · ${r.beneficiaries} pers.` : ""}</p>
              {r.comment && <p className="rounded-lg bg-paper p-2" dir="auto">{r.comment}</p>}
              <p className="text-sm">Motifs : {r.moderation_flags.map((f) => FLAG_FR[f] ?? f).join(", ") || "—"} {r.open_abuse > 0 && `· ${r.open_abuse} abus ouvert(s)`}</p>
              {open === r.id && <ReportDetail id={r.id} isAdmin={isAdmin} />}
              <div className="flex flex-wrap gap-2">
                <Button className="min-h-10" onClick={() => run("admin_moderate", { p_report: r.id, p_action: "approve", p_note: null })}>Publier</Button>
                <Button className="min-h-10" variant="danger" onClick={() => run("admin_moderate", { p_report: r.id, p_action: "reject", p_note: null })}>Rejeter et effacer</Button>
                <Button className="min-h-10" variant="ghost" onClick={() => setOpen(open === r.id ? null : r.id)}>Détails</Button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={`Photos à valider (${data?.photos.length ?? "…"})`}>
        <Notice>Une photo n'est jamais publique. Validez uniquement un repère sans personne, sans visage, sans plaque ni adresse lisible.</Notice>
        {data?.photos.length === 0 && <p className="text-muted">Aucune photo en attente.</p>}
        <ul className="space-y-3">
          {data?.photos.map((p) => (
            <li key={p.id} className="space-y-2 rounded-xl ring-1 ring-line p-3">
              <p className="text-sm">{p.city_name ?? "—"} · {fmt(p.created_at)}</p>
              <PhotoPreview path={p.photo_path} />
              <div className="flex gap-2">
                <Button className="min-h-10" onClick={() => run("admin_photo", { p_report: p.id, p_action: "approve" })}>Valider</Button>
                <Button className="min-h-10" variant="danger" onClick={() => run("admin_photo", { p_report: p.id, p_action: "reject" })}>Refuser et supprimer</Button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
interface Abuse { id: string; report_id: string; reason: string; details: string | null; created_at: string; from_association: boolean; moderation: string; city_name: string | null; comment: string | null }

export function AbuseTab() {
  const { data, error, load } = useRpc<Abuse[]>("admin_abuse", { p_status: "open" });
  const { msg, run } = useAction(load);
  return (
    <Section title="Signalements d'abus ouverts" actions={<Button variant="ghost" onClick={load}>Actualiser</Button>}>
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {data?.length === 0 && <p className="text-muted">Aucun signalement ouvert.</p>}
      <ul className="space-y-3">
        {data?.map((a) => (
          <li key={a.id} className="space-y-2 rounded-xl ring-1 ring-line p-3">
            <p className="font-semibold">{REASON_FR[a.reason] ?? a.reason}{a.from_association && " (association vérifiée)"}</p>
            <p className="text-sm text-muted">{a.city_name ?? "—"} · {fmt(a.created_at)} · état du besoin : {a.moderation}</p>
            {a.details && <p className="rounded-lg bg-paper p-2 text-sm" dir="auto">{a.details}</p>}
            {a.comment && <p className="text-sm">Commentaire public : <span dir="auto">{a.comment}</span></p>}
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-10" variant="danger" onClick={() => run("admin_moderate", { p_report: a.report_id, p_action: "remove", p_note: a.reason })}>Retirer le signalement</Button>
              <Button className="min-h-10" variant="secondary" onClick={() => run("admin_moderate", { p_report: a.report_id, p_action: "approve", p_note: "abus rejeté" })}>Rétablir (abus infondé)</Button>
              <Button className="min-h-10" variant="ghost" onClick={() => run("admin_abuse_resolve", { p_id: a.id, p_action: "dismiss" })}>Classer</Button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------------------
interface AssocRow { id: string; name: string; rna: string | null; city: string | null; contact_email: string; website: string | null; status: string; created_at: string }

export function AssociationsTab() {
  const [filter, setFilter] = useState<string>("pending");
  const { data, error, load } = useRpc<AssocRow[]>("admin_associations", { p_status: filter || null });
  const { msg, run } = useAction(load);
  return (
    <Section title="Associations" actions={
      <select value={filter} onChange={(e) => setFilter(e.target.value)} className="min-h-11 rounded-xl border border-line px-3 text-sm" aria-label="Filtrer par statut">
        <option value="pending">En attente</option><option value="verified">Vérifiées</option>
        <option value="rejected">Refusées</option><option value="suspended">Suspendues</option><option value="">Toutes</option>
      </select>}>
      <Notice>Vérifiez manuellement chaque association (numéro RNA sur l'annuaire officiel des associations, site web, contact) avant de lui attribuer le badge.</Notice>
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {data?.length === 0 && <p className="text-muted">Aucune association.</p>}
      <ul className="space-y-3">
        {data?.map((a) => (
          <li key={a.id} className="space-y-1 rounded-xl ring-1 ring-line p-3 text-sm">
            <p className="text-base font-semibold">{a.name} <span className="text-sm font-normal text-muted">({a.status})</span></p>
            <p>RNA/SIREN : {a.rna ?? "—"} · Ville : {a.city ?? "—"}</p>
            <p>Contact : {a.contact_email}{a.website && <> · <a href={a.website} target="_blank" rel="noopener noreferrer" className="text-forest underline">{a.website}</a></>}</p>
            <p className="text-muted">Demande du {fmt(a.created_at)}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {a.status !== "verified" && <Button className="min-h-10" onClick={() => run("admin_association_set", { p_id: a.id, p_status: "verified", p_note: null })}>Vérifier</Button>}
              {a.status === "pending" && <Button className="min-h-10" variant="danger" onClick={() => run("admin_association_set", { p_id: a.id, p_status: "rejected", p_note: null })}>Refuser</Button>}
              {a.status === "verified" && <Button className="min-h-10" variant="danger" onClick={() => run("admin_association_set", { p_id: a.id, p_status: "suspended", p_note: null })}>Suspendre</Button>}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------------------
interface Config { categories: Array<{ code: string; ttl_hours: number; enabled: boolean }>; settings: Record<string, unknown> }
const NUMERIC_SETTINGS: Array<[string, string]> = [
  ["help_intent_ttl_hours", "Expiration d'une aide prévue non confirmée (heures, 1–48)"],
  ["cell_m_consented", "Maille publique avec accord (mètres, 300–5000)"],
  ["cell_m_anonymous", "Maille publique sans accord (mètres, 1000–10000)"],
  ["abuse_auto_hide_threshold", "Signalements d'abus distincts avant masquage automatique (1–10)"],
  ["retention_content_days", "Rétention des commentaires et photos après expiration (jours, 1–30)"],
  ["retention_location_days", "Généralisation de la localisation après expiration (jours, 7–365)"],
  ["push_min_interval_minutes", "Intervalle minimal entre deux notifications (minutes, 5–1440)"],
];

export function ConfigTab() {
  const { data, error, load } = useRpc<Config>("admin_config");
  const { msg, run } = useAction(load);
  const [draft, setDraft] = useState<Record<string, string>>({});
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!data) return <Spinner label="Chargement…" />;
  return (
    <div className="space-y-4">
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
      <Section title="Catégories et durées d'expiration">
        <ul className="space-y-2">
          {data.categories.map((c) => (
            <li key={c.code} className="flex flex-wrap items-center gap-3">
              <span className="w-52 font-semibold">{CAT_FR[c.code] ?? c.code}</span>
              <label className="flex items-center gap-2 text-sm">
                Durée (h)
                <input type="number" min={1} max={2160} defaultValue={c.ttl_hours} className={`${inputClass} w-24`}
                  onChange={(e) => setDraft({ ...draft, [`cat:${c.code}`]: e.target.value })} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" defaultChecked={c.enabled} className="size-5 accent-[#28634F]"
                  onChange={(e) => setDraft({ ...draft, [`en:${c.code}`]: String(e.target.checked) })} />
                Active
              </label>
              <Button className="min-h-10" variant="secondary" onClick={() => run("admin_set_category", {
                p_code: c.code,
                p_ttl_hours: Number(draft[`cat:${c.code}`] ?? c.ttl_hours),
                p_enabled: draft[`en:${c.code}`] ? draft[`en:${c.code}`] === "true" : c.enabled,
              })}>Enregistrer</Button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Réglages">
        <ul className="space-y-3">
          {NUMERIC_SETTINGS.map(([k, label]) => (
            <li key={k} className="flex flex-wrap items-end gap-3">
              <label className="flex-1 text-sm">
                <span className="block font-semibold">{label}</span>
                <input type="number" defaultValue={Number(data.settings[k])} className={`${inputClass} mt-1 max-w-32`}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              </label>
              <Button className="min-h-10" variant="secondary" onClick={() => run("admin_set_setting", { p_key: k, p_value: Number(draft[k] ?? data.settings[k]) })}>Enregistrer</Button>
            </li>
          ))}
        </ul>
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Limites de débit et quotas (JSON)</summary>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-paper p-3 text-xs" dir="ltr">{JSON.stringify({ rate_limits: data.settings.rate_limits, quotas: data.settings.quotas }, null, 2)}</pre>
          <p className="text-muted">Modifiables via SQL ou l'API admin_set_setting (types contrôlés).</p>
        </details>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function StatsTab() {
  const { data, error } = useRpc<Record<string, unknown>>("admin_stats");
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!data) return <Spinner label="Chargement…" />;
  const rows: Array<[string, unknown]> = [
    ["Repas déclarés distribués", data.meals_declared], ["Aides matérielles déclarées", data.material_declared],
    ["Aides confirmées", data.aids_confirmed], ["Villes actives", data.active_cities], ["Besoins actifs", data.active_needs],
    ["Signalements (total, hors démo)", data.reports_total], ["En attente de modération", data.reports_pending],
    ["Abus ouverts", data.abuse_open], ["Abonnements aux notifications", data.push_subscriptions],
  ];
  return (
    <Section title="Statistiques nationales">
      <dl className="grid gap-2 sm:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-paper p-3">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="font-display text-2xl font-bold text-forest">{String(v ?? 0)}</dd>
          </div>
        ))}
      </dl>
      <h3 className="font-semibold">Besoins actifs par catégorie</h3>
      <p className="text-sm">{Object.entries((data.by_category as Record<string, number>) ?? {}).map(([c, n]) => `${CAT_FR[c] ?? c} : ${n}`).join(" · ") || "—"}</p>
      <h3 className="font-semibold">Associations</h3>
      <p className="text-sm">{Object.entries((data.associations as Record<string, number>) ?? {}).map(([s, n]) => `${s} : ${n}`).join(" · ") || "—"}</p>
    </Section>
  );
}

// ---------------------------------------------------------------------------
interface Quotas {
  quotas: Record<string, number>; db_bytes: number; storage_bytes: number | null;
  usage_month: Record<string, number> | null; rows: Record<string, number>;
}

function Meter({ label, value, max, format }: { label: string; value: number; max: number; format: (n: number) => string }) {
  const pct = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm"><span className="font-semibold">{label}</span><span>{format(value)} / {format(max)}</span></div>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-sage-light" role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={`h-full rounded-full ${pct > 80 ? "bg-amber" : "bg-forest"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function QuotasTab() {
  const { data, error } = useRpc<Quotas>("admin_quotas");
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!data) return <Spinner label="Chargement…" />;
  const q = data.quotas;
  const u = data.usage_month ?? {};
  return (
    <div className="space-y-4">
      <Section title="Quotas techniques (mois en cours)">
        <Meter label="Base de données" value={data.db_bytes} max={q.db_bytes ?? 0} format={bytes} />
        <Meter label="Stockage des photos" value={data.storage_bytes ?? 0} max={q.storage_bytes ?? 0} format={bytes} />
        <Meter label="Appels de la fonction API" value={u.edge_api ?? 0} max={q.edge_invocations_month ?? 0} format={(n) => n.toLocaleString("fr-FR")} />
        <p className="text-sm text-muted">Notifications envoyées ce mois : {(u.push_sent ?? 0).toLocaleString("fr-FR")} · Exécutions de la tâche planifiée : {(u.edge_cron ?? 0).toLocaleString("fr-FR")}</p>
        <p className="text-sm text-muted">Lignes : {Object.entries(data.rows).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
      </Section>
      <Section title="Coûts">
        <p className="text-sm">
          Les valeurs ci-dessus sont mesurées par l'application et comparées aux plafonds gratuits configurés. Les coûts réels ne sont
          disponibles que dans les tableaux de bord des prestataires :
        </p>
        <ul className="list-disc space-y-1 ps-5 text-sm">
          <li><a className="text-forest underline" href="https://supabase.com/dashboard/org/_/usage" target="_blank" rel="noopener noreferrer">Supabase — utilisation et facturation</a></li>
          <li><a className="text-forest underline" href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">Cloudflare — Pages et Turnstile</a></li>
        </ul>
        <p className="text-sm text-muted">Mettez à jour les plafonds (réglage « quotas ») si les offres des prestataires évoluent.</p>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
interface AuditRow { id: number; at: string; actor: string | null; actor_role: string; action: string; target_type: string | null; target_id: string | null; details: Record<string, unknown> }

export function AuditTab() {
  const [before, setBefore] = useState<number | null>(null);
  const { data, error } = useRpc<AuditRow[]>("admin_audit", { p_limit: 100, p_before: before });
  return (
    <Section title="Journal des actions administratives">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead><tr className="text-muted"><th className="p-2 text-start">Date</th><th className="p-2 text-start">Rôle</th><th className="p-2 text-start">Action</th><th className="p-2 text-start">Cible</th><th className="p-2 text-start">Détails</th></tr></thead>
          <tbody>
            {data?.map((r) => (
              <tr key={r.id} className="border-t border-line align-top">
                <td className="whitespace-nowrap p-2">{fmt(r.at)}</td>
                <td className="p-2">{r.actor_role}</td>
                <td className="p-2 font-mono text-xs">{r.action}</td>
                <td className="p-2 font-mono text-xs">{r.target_type}:{r.target_id?.slice(0, 8)}</td>
                <td className="p-2 font-mono text-xs" dir="ltr">{JSON.stringify(r.details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && data.length === 100 && <Button variant="secondary" onClick={() => setBefore(data[data.length - 1]!.id)}>Plus ancien</Button>}
    </Section>
  );
}

// ---------------------------------------------------------------------------
export function StaffTab() {
  const { data, error, load } = useRpc<Array<{ user_id: string; role: string; email: string | null; created_at: string }>>("admin_staff");
  const { msg, run } = useAction(load);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("moderator");
  return (
    <Section title="Équipe">
      <Notice>Chaque membre doit d'abord créer un compte (espace associations ou inscription Supabase), puis activer la double authentification à sa première connexion ici.</Notice>
      {msg && <Notice tone={msg.tone} role="status">{msg.text}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="space-y-2">
        {data?.map((s) => (
          <li key={s.user_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper p-3 text-sm">
            <span>{s.email ?? s.user_id} — <strong>{s.role}</strong></span>
            {s.email && <Button className="min-h-10" variant="danger" onClick={() => run("admin_staff_set", { p_email: s.email, p_role: null })}>Retirer</Button>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1 text-sm"><span className="block font-semibold">E-mail</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputClass} mt-1`} /></label>
        <select value={role} onChange={(e) => setRole(e.target.value)} className="min-h-12 rounded-xl border border-line px-3" aria-label="Rôle">
          <option value="moderator">Modérateur</option><option value="admin">Administrateur</option>
        </select>
        <Button onClick={() => run("admin_staff_set", { p_email: email, p_role: role })} disabled={!email}>Ajouter / modifier</Button>
      </div>
    </Section>
  );
}
