import { Bell, BellOff, Download } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGS, PUSH_RADII, type Lang } from "../../supabase/functions/_shared/domain.ts";
import { Turnstile } from "../components/Turnstile.tsx";
import { Button, Card, Notice, Page, PageHeader } from "../components/ui.tsx";
import { LANG_STORAGE_KEY, LANGUAGE_NAMES, currentLang } from "../i18n/index.ts";
import { AppError } from "../lib/api.ts";
import { config } from "../lib/config.ts";
import { canInstall, onInstallChange, promptInstall } from "../lib/pwa.ts";
import { disablePush, enablePush, getPushState, isIos, isStandalone, pushConfigured, pushSupported } from "../lib/push.ts";
import { clearAllLocal, removeKey } from "../lib/storage.ts";
import { useAppState } from "../state/AppState.tsx";

function PushPanel() {
  const { t } = useTranslation();
  const { center } = useAppState();
  const [state, setState] = useState(getPushState);
  const [radius, setRadius] = useState<number>(state?.radiusKm ?? 10);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);

  const ios = isIos();
  const iosNeedsInstall = ios && !isStandalone();
  const supported = pushSupported();

  async function enable() {
    if (!center) return;
    if (!captcha) return setMsg({ tone: "error", text: t("captcha.error") });
    setBusy(true);
    setMsg(null);
    try {
      await enablePush({ lat: center.lat, lng: center.lng, label: center.label ?? "", radiusKm: radius, lang: currentLang(), captcha });
      setState(getPushState());
      setMsg({ tone: "success", text: t("push.enabled", { km: radius }) });
    } catch (e) {
      const text = (e as Error).message === "denied" ? t("push.denied") : t(`errors.${e instanceof AppError ? e.code : "server_error"}`);
      setMsg({ tone: "error", text });
    } finally {
      setBusy(false);
      setCaptcha(null);
      setCaptchaKey((k) => k + 1);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      await disablePush();
    } finally {
      setState(null);
      setBusy(false);
      setMsg({ tone: "info", text: t("push.disabled") });
    }
  }

  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-bold">{t("push.title")}</h2>
      <p className="text-sm text-muted">{t("push.intro")}</p>
      {!pushConfigured() ? (
        <Notice>{t("push.notConfigured")}</Notice>
      ) : iosNeedsInstall ? (
        <Notice>{t("push.ios")}</Notice>
      ) : !supported ? (
        <Notice>{t("push.unsupported")}</Notice>
      ) : state ? (
        <>
          <Notice tone="success" role="status">{t("push.enabled", { km: state.radiusKm })}{state.label ? ` — ${state.label}` : ""}</Notice>
          <Button variant="danger" onClick={disable} disabled={busy} icon={<BellOff aria-hidden className="size-4" />}>{t("push.disable")}</Button>
        </>
      ) : (
        <>
          <p className="text-sm">
            <span className="font-semibold">{t("push.zone")}</span>{" — "}
            {center ? (center.label || t("push.zoneCurrent")) : <span className="text-muted">{t("push.zoneNone")}</span>}
          </p>
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="mb-1 text-sm font-semibold">{t("push.radius")}</legend>
            {PUSH_RADII.map((r) => (
              <label key={r} className={`inline-flex min-h-11 cursor-pointer items-center rounded-xl px-4 font-semibold ring-1 ring-inset ${radius === r ? "bg-forest text-white ring-forest" : "bg-white ring-line"}`}>
                <input type="radio" name="push-radius" className="sr-only" checked={radius === r} onChange={() => setRadius(r)} />
                {t("app.km", { km: r })}
              </label>
            ))}
          </fieldset>
          {center && <Turnstile onToken={setCaptcha} resetKey={captchaKey} />}
          <Button onClick={enable} disabled={busy || !center} icon={<Bell aria-hidden className="size-4" />}>{t("push.enable")}</Button>
        </>
      )}
      {msg && <Notice tone={msg.tone === "info" ? "info" : msg.tone} role="status">{msg.text}</Notice>}
    </Card>
  );
}

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { prefs, setPrefs } = useAppState();
  const [installable, setInstallable] = useState(canInstall());
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    const off = onInstallChange(() => setInstallable(canInstall()));
    return () => void off();
  }, []);

  function changeLang(v: string) {
    if (v === "auto") {
      removeKey(LANG_STORAGE_KEY);
      const nav = (navigator.language || "fr").slice(0, 2);
      void i18n.changeLanguage((LANGS as readonly string[]).includes(nav) ? nav : "fr");
      removeKey(LANG_STORAGE_KEY);
    } else {
      void i18n.changeLanguage(v as Lang);
    }
  }

  return (
    <>
      <PageHeader title={t("settings.title")} />
      <Page className="space-y-4">
        <Card className="space-y-2">
          <label htmlFor="lang" className="block text-lg font-bold">{t("settings.language")}</label>
          <select id="lang" value={currentLang()} onChange={(e) => changeLang(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-line bg-white px-3 text-base">
            {LANGS.map((l) => (
              <option key={l} value={l} lang={l}>{LANGUAGE_NAMES[l]}</option>
            ))}
            <option value="auto">{t("settings.languageAuto")}</option>
          </select>
        </Card>

        <PushPanel />

        <Card className="space-y-1">
          <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
            <span>
              <span className="block text-lg font-bold">{t("settings.motion")}</span>
              <span className="block text-sm text-muted">{t("settings.motionHelp")}</span>
            </span>
            <input type="checkbox" role="switch" checked={prefs.reduceMotion} onChange={(e) => setPrefs({ reduceMotion: e.target.checked })}
              className="size-6 shrink-0 accent-[#28634F]" />
          </label>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">{t("settings.install")}</h2>
          <p className="text-sm text-muted">{t("settings.installHelp")}</p>
          {isStandalone() ? (
            <Notice tone="success">{t("settings.installDone")}</Notice>
          ) : installable ? (
            <Button variant="secondary" onClick={() => void promptInstall()} icon={<Download aria-hidden className="size-4" />}>{t("settings.install")}</Button>
          ) : isIos() ? (
            <Notice>{t("settings.iosInstall")}</Notice>
          ) : null}
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">{t("settings.data")}</h2>
          <p className="text-sm text-muted">{t("settings.dataHelp")}</p>
          <Button variant="danger" onClick={async () => {
            if (!window.confirm(t("settings.clearConfirm"))) return;
            if (getPushState()) await disablePush().catch(() => {});
            clearAllLocal();
            setCleared(true);
          }}>{t("settings.clear")}</Button>
          {cleared && <Notice tone="success" role="status">{t("settings.cleared")}</Notice>}
        </Card>

        <p className="text-center text-xs text-muted">{t("settings.version", { v: config.version })}</p>
      </Page>
    </>
  );
}
