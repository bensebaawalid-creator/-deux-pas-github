// Formatage localisé des dates et distances (API Intl, aucune dépendance).

export function relativeTime(iso: string, lang: string, now = Date.now()): string {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  if (abs < 60) return rtf.format(0, "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

export function dateTime(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

export function timeOnly(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, { timeStyle: "short" }).format(new Date(iso));
}

export function dateOnly(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(new Date(iso));
}

export function km(n: number, lang: string): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);
}

export function integer(n: number, lang: string): string {
  return new Intl.NumberFormat(lang).format(n);
}
