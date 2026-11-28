// Analyse de texte partagée (navigateur, fonctions Edge, tests).
// Le contrôle autoritaire est refait en base (app.text_flags) avec les mêmes règles.
import { MODERATION_RULES, NORMALIZE_MAP } from "./moderation-rules.ts";

export const COMMENT_MAX = 280;

export type TextFlag = "phone" | "email" | "url" | "address" | "name" | "medical" | "forbidden";

const compiled = MODERATION_RULES.map((r) => ({ ...r, re: new RegExp(r.pattern) }));

export function normalizeText(input: string): string {
  let out = "";
  for (const ch of input.toLowerCase()) out += NORMALIZE_MAP[ch] ?? ch;
  return out.replace(/\s+/g, " ");
}

export interface TextAnalysis {
  /** Motifs détectés, triés et sans doublon. */
  flags: TextFlag[];
  /** Coordonnées personnelles : le texte doit être corrigé avant envoi. */
  blocked: boolean;
  /** Contenu à risque : publication après validation humaine uniquement. */
  needsReview: boolean;
}

export function analyzeText(input: string | null | undefined): TextAnalysis {
  const text = normalizeText(input ?? "");
  const flags = new Set<TextFlag>();
  let blocked = false;
  let needsReview = false;
  if (text.trim().length > 0) {
    for (const r of compiled) {
      if (r.re.test(text)) {
        flags.add(r.flag as TextFlag);
        if (r.severity === "block") blocked = true;
        else needsReview = true;
      }
    }
  }
  return { flags: [...flags].sort(), blocked, needsReview };
}
