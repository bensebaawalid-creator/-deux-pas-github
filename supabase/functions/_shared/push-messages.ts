// Textes des notifications Web Push (six langues). Aucune donnée personnelle,
// aucune position individuelle : seulement des catégories et des communes.
import type { Lang } from "./domain.ts";

const CATS: Record<Lang, Record<string, string>> = {
  fr: { meal: "repas", water: "eau", clothes: "vêtements", shoes: "chaussures", blankets: "couvertures", hygiene: "hygiène", other: "autres besoins" },
  en: { meal: "meals", water: "water", clothes: "clothes", shoes: "shoes", blankets: "blankets", hygiene: "hygiene", other: "other needs" },
  ar: { meal: "وجبات", water: "ماء", clothes: "ملابس", shoes: "أحذية", blankets: "أغطية", hygiene: "مستلزمات النظافة", other: "احتياجات أخرى" },
  es: { meal: "comida", water: "agua", clothes: "ropa", shoes: "calzado", blankets: "mantas", hygiene: "higiene", other: "otras necesidades" },
  uk: { meal: "їжа", water: "вода", clothes: "одяг", shoes: "взуття", blankets: "ковдри", hygiene: "гігієна", other: "інші потреби" },
  ro: { meal: "mese", water: "apă", clothes: "haine", shoes: "încălțăminte", blankets: "pături", hygiene: "igienă", other: "alte nevoi" },
};

const TEXT: Record<Lang, { title: string; one: string; many: string; near: string }> = {
  fr: { title: "À Deux Pas", one: "Nouveau besoin", many: "{n} nouveaux besoins", near: "près de {c}" },
  en: { title: "À Deux Pas", one: "New need", many: "{n} new needs", near: "near {c}" },
  ar: { title: "À Deux Pas", one: "احتياج جديد", many: "{n} احتياجات جديدة", near: "بالقرب من {c}" },
  es: { title: "À Deux Pas", one: "Nueva necesidad", many: "{n} nuevas necesidades", near: "cerca de {c}" },
  uk: { title: "À Deux Pas", one: "Нова потреба", many: "Нових потреб: {n}", near: "поблизу {c}" },
  ro: { title: "À Deux Pas", one: "Nevoie nouă", many: "{n} nevoi noi", near: "lângă {c}" },
};

export interface PushItem {
  lang: string;
  categories: string[];
  cities: string[];
  count: number;
  center_lat: number;
  center_lng: number;
}

export function buildPushPayload(item: PushItem): { title: string; body: string; url: string; tag: string } {
  const lang = (item.lang in TEXT ? item.lang : "fr") as Lang;
  const t = TEXT[lang];
  const head = item.count > 1 ? t.many.replace("{n}", String(item.count)) : t.one;
  const cities = item.cities.filter(Boolean).slice(0, 2).join(", ");
  const cats = item.categories.map((c) => CATS[lang][c] ?? c).join(", ");
  const body = [head + (cities ? " " + t.near.replace("{c}", cities) : ""), cats].filter(Boolean).join(" · ");
  const url = `/?lat=${item.center_lat.toFixed(2)}&lng=${item.center_lng.toFixed(2)}`;
  return { title: t.title, body, url, tag: "adp-new-needs" };
}
