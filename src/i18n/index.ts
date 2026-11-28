import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import { LANGS, type Lang } from "../../supabase/functions/_shared/domain.ts";
import { fr } from "./locales/fr.ts";

// Le français (langue de repli) est inclus ; les autres langues sont chargées à la demande.
const loaders: Record<string, () => Promise<Record<string, unknown>>> = {
  en: () => import("./locales/en.ts").then((m) => m.en),
  ar: () => import("./locales/ar.ts").then((m) => m.ar),
  es: () => import("./locales/es.ts").then((m) => m.es),
  uk: () => import("./locales/uk.ts").then((m) => m.uk),
  ro: () => import("./locales/ro.ts").then((m) => m.ro),
};

export const LANGUAGE_NAMES: Record<Lang, string> = {
  fr: "Français",
  en: "English",
  ar: "العربية",
  es: "Español",
  uk: "Українська",
  ro: "Română",
};

export const RTL_LANGS: ReadonlySet<string> = new Set(["ar"]);
export const LANG_STORAGE_KEY = "adp-lang";

export function applyDocumentLanguage(lng: string) {
  const lang = (LANGS as readonly string[]).includes(lng) ? lng : "fr";
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL_LANGS.has(lang) ? "rtl" : "ltr";
}

export function currentLang(): Lang {
  const l = (i18n.resolvedLanguage ?? i18n.language ?? "fr").slice(0, 2);
  return ((LANGS as readonly string[]).includes(l) ? l : "fr") as Lang;
}

void i18n
  .use({
    type: "backend",
    init() {},
    read(lng: string, _ns: string, cb: (err: unknown, data?: Record<string, unknown>) => void) {
      const load = loaders[lng];
      if (!load) return cb(null, {});
      load().then((d) => cb(null, d), (e) => cb(e));
    },
  })
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { fr: { translation: fr } },
    partialBundledLanguages: true,
    supportedLngs: [...LANGS],
    nonExplicitSupportedLngs: true,
    load: "languageOnly",
    fallbackLng: "fr",
    interpolation: { escapeValue: false }, // React échappe déjà
    detection: {
      order: ["localStorage", "navigator"],
      lookupLocalStorage: LANG_STORAGE_KEY,
      caches: ["localStorage"],
    },
    returnNull: false,
  });

applyDocumentLanguage(currentLang());
i18n.on("languageChanged", () => applyDocumentLanguage(currentLang()));

export default i18n;
