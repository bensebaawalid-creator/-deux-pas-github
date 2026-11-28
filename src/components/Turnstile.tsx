// Widget Cloudflare Turnstile (anti-robot, sans traceur publicitaire).
// Le script n'est chargé qu'au moment où une action en a besoin.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { captchaBypass, config } from "../lib/config.ts";
import { currentLang } from "../i18n/index.ts";

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
  reset(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loader: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loader ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.defer = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    s.onerror = () => {
      loader = null;
      reject(new Error("turnstile"));
    };
    document.head.appendChild(s);
  });
  return loader;
}

interface Props {
  onToken: (token: string | null) => void;
  /** Changer cette valeur réinitialise le widget (jeton à usage unique). */
  resetKey?: number;
}

export function Turnstile({ onToken, resetKey = 0 }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const cb = useRef(onToken);
  cb.current = onToken;

  useEffect(() => {
    if (captchaBypass) {
      cb.current("dev-bypass-token-" + resetKey);
      return;
    }
    if (!config.turnstileSiteKey || !ref.current) return;
    let id: string | null = null;
    let cancelled = false;
    cb.current(null);
    loadTurnstile()
      .then((ts) => {
        if (cancelled || !ref.current) return;
        id = ts.render(ref.current, {
          sitekey: config.turnstileSiteKey,
          language: currentLang(),
          appearance: "interaction-only",
          callback: (token: string) => cb.current(token),
          "expired-callback": () => cb.current(null),
          "error-callback": () => {
            cb.current(null);
            setFailed(true);
          },
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [resetKey]);

  if (captchaBypass) return null;
  return (
    <div aria-label={t("captcha.label")} role="group">
      <div ref={ref} />
      {failed && (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {t("captcha.error")}
        </p>
      )}
    </div>
  );
}
