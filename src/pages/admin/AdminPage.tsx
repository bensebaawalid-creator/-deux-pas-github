// Espace d'administration (interface en français, réservée à l'équipe).
// Non lié depuis l'application publique ; protégé par Supabase Auth + TOTP (aal2)
// et par les contrôles de rôle en base. Toutes les actions sont journalisées.
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, Notice, Page, PageHeader, Spinner } from "../../components/ui.tsx";
import { isConfigured } from "../../lib/config.ts";
import { authedRpc, getSupabase } from "../../lib/supabase.ts";
import { LoginForm, MfaStep } from "./AdminAuth.tsx";
import { AbuseTab, AssociationsTab, AuditTab, ConfigTab, ModerationTab, QuotasTab, StaffTab, StatsTab } from "./AdminTabs.tsx";

interface WhoAmI {
  is_staff: boolean;
  role: "moderator" | "admin" | null;
  aal: string;
  mfa_ok: boolean;
}

const TABS = [
  { id: "moderation", label: "Modération", admin: false },
  { id: "abuse", label: "Abus", admin: false },
  { id: "stats", label: "Statistiques", admin: false },
  { id: "associations", label: "Associations", admin: true },
  { id: "config", label: "Configuration", admin: true },
  { id: "quotas", label: "Quotas et coûts", admin: true },
  { id: "audit", label: "Journal", admin: true },
  { id: "staff", label: "Équipe", admin: true },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function AdminPage() {
  const [sb, setSb] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [who, setWho] = useState<WhoAmI | null>(null);
  const [tab, setTab] = useState<TabId>("moderation");

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    document.documentElement.lang = "fr";
    return () => meta.remove();
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    let unsub: (() => void) | undefined;
    void getSupabase().then((client) => {
      setSb(client);
      void client.auth.getSession().then(({ data }) => setSession(data.session));
      unsub = client.auth.onAuthStateChange((_e, s) => setSession(s)).data.subscription.unsubscribe;
    });
    return () => unsub?.();
  }, []);

  const refreshWho = useCallback(() => {
    authedRpc<WhoAmI>("admin_whoami").then(setWho).catch(() => setWho(null));
  }, []);
  useEffect(() => {
    if (session) refreshWho();
    else setWho(null);
  }, [session, refreshWho]);

  const isAdmin = who?.role === "admin";

  return (
    <>
      <PageHeader title="Administration" back={false}>
        {session && sb && <Button variant="ghost" onClick={() => void sb.auth.signOut()}>Se déconnecter</Button>}
      </PageHeader>
      <Page className="max-w-5xl space-y-4 pb-10" >
        {!isConfigured && <Notice tone="warn">Supabase n'est pas configuré (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY).</Notice>}
        {isConfigured && session === undefined && <Spinner label="Chargement…" />}
        {sb && session === null && <LoginForm sb={sb} />}
        {sb && session && who && !who.is_staff && <Notice tone="error">Ce compte n'a pas accès à l'administration.</Notice>}
        {sb && session && who?.is_staff && !who.mfa_ok && <MfaStep sb={sb} onDone={refreshWho} />}
        {who?.mfa_ok && (
          <>
            <nav aria-label="Sections d'administration" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4">
              {TABS.filter((t) => !t.admin || isAdmin).map((t) => (
                <button key={t.id} type="button" aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}
                  className={`min-h-11 shrink-0 rounded-xl px-4 text-sm font-semibold ${tab === t.id ? "bg-forest text-white" : "bg-white text-forest ring-1 ring-inset ring-line"}`}>
                  {t.label}
                </button>
              ))}
            </nav>
            <Card className="text-sm text-muted">Rôle : <strong className="text-ink">{who.role === "admin" ? "administrateur" : "modérateur"}</strong> · double authentification active</Card>
            {tab === "moderation" && <ModerationTab isAdmin={isAdmin} />}
            {tab === "abuse" && <AbuseTab />}
            {tab === "stats" && <StatsTab />}
            {isAdmin && tab === "associations" && <AssociationsTab />}
            {isAdmin && tab === "config" && <ConfigTab />}
            {isAdmin && tab === "quotas" && <QuotasTab />}
            {isAdmin && tab === "audit" && <AuditTab />}
            {isAdmin && tab === "staff" && <StaffTab />}
          </>
        )}
      </Page>
    </>
  );
}
