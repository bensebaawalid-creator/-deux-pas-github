// Authentification renforcée de l'équipe : mot de passe + TOTP (aal2) obligatoire.
// Les droits sont vérifiés en base à chaque appel (rôle + aal2) : l'interface ne
// fait que refléter ces contrôles.
import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Field, inputClass, Notice } from "../../components/ui.tsx";

export function LoginForm({ sb }: { sb: SupabaseClient }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await sb.auth.signInWithPassword({ email, password });
    if (err) setError("Identifiants invalides.");
    setBusy(false);
  }
  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <h2 className="text-lg font-bold">Connexion de l'équipe</h2>
        <Field label="E-mail" htmlFor="adm-email">
          <input id="adm-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Mot de passe" htmlFor="adm-pass">
          <input id="adm-pass" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" block disabled={busy}>Se connecter</Button>
      </form>
    </Card>
  );
}

/** Étape de double authentification : enrôlement TOTP la première fois, puis vérification. */
export function MfaStep({ sb, onDone }: { sb: SupabaseClient; onDone: () => void }) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const { data } = await sb.auth.mfa.listFactors();
      const verified = data?.totp.find((f) => f.status === "verified");
      if (verified) {
        setFactorId(verified.id);
        return;
      }
      const { data: enrolled, error: err } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "À Deux Pas " + new Date().toISOString().slice(0, 10) });
      if (err || !enrolled) return setError("Impossible d'activer la double authentification. Vérifiez que le MFA TOTP est activé dans Supabase.");
      setFactorId(enrolled.id);
      setQr(enrolled.totp.qr_code);
      setSecret(enrolled.totp.secret);
    })();
  }, [sb]);

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setError(null);
    const { data: ch, error: e1 } = await sb.auth.mfa.challenge({ factorId });
    if (e1 || !ch) return setError("Échec de la vérification.");
    const { error: e2 } = await sb.auth.mfa.verify({ factorId, challengeId: ch.id, code: code.trim() });
    if (e2) return setError("Code incorrect.");
    onDone();
  }

  return (
    <Card>
      <form onSubmit={verify} className="space-y-4">
        <h2 className="text-lg font-bold">Double authentification</h2>
        {qr ? (
          <>
            <p className="text-sm">Scannez ce code avec une application d'authentification (par exemple Aegis, FreeOTP ou 2FAS), puis saisissez le code à 6 chiffres.</p>
            <img src={qr} alt="QR code d'enrôlement TOTP" className="mx-auto size-48" />
            {secret && <p className="break-all text-center font-mono text-xs text-muted">{secret}</p>}
          </>
        ) : (
          <p className="text-sm">Saisissez le code à 6 chiffres de votre application d'authentification.</p>
        )}
        <Field label="Code" htmlFor="adm-totp">
          <input id="adm-totp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${inputClass} max-w-40 text-center font-mono text-lg tracking-widest`} />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" disabled={!factorId || code.length !== 6}>Vérifier</Button>
      </form>
    </Card>
  );
}
