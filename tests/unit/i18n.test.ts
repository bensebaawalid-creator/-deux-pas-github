import { describe, expect, it } from "vitest";
import { ar } from "../../src/i18n/locales/ar.ts";
import { en } from "../../src/i18n/locales/en.ts";
import { es } from "../../src/i18n/locales/es.ts";
import { fr } from "../../src/i18n/locales/fr.ts";
import { ro } from "../../src/i18n/locales/ro.ts";
import { uk } from "../../src/i18n/locales/uk.ts";
import { ERROR_CODES, CATEGORY_CODES, ABUSE_REASONS } from "../../supabase/functions/_shared/domain.ts";

type Tree = { [k: string]: string | Tree };
function flatten(o: Tree, prefix = ""): Record<string, string> {
  return Object.entries(o).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") acc[key] = v;
    else Object.assign(acc, flatten(v, key));
    return acc;
  }, {});
}
const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

const ref = flatten(fr);
const others = { en, ar, es, uk, ro } as const;

describe("traductions (6 langues)", () => {
  it.each(Object.entries(others))("%s : mêmes clés, aucune vide, mêmes variables", (_lang, dict) => {
    const flat = flatten(dict as unknown as Tree);
    expect(Object.keys(flat).sort()).toEqual(Object.keys(ref).sort());
    for (const [k, v] of Object.entries(flat)) {
      expect(v.trim(), k).not.toBe("");
      expect(vars(v), k).toEqual(vars(ref[k]!));
    }
  });

  it("chaque code d'erreur, catégorie et motif d'abus est traduit", () => {
    for (const c of ERROR_CODES) expect(ref[`errors.${c}`], c).toBeTruthy();
    for (const c of CATEGORY_CODES) expect(ref[`categories.${c}`], c).toBeTruthy();
    for (const c of ABUSE_REASONS) expect(ref[`abuse.${c}`], c).toBeTruthy();
  });

  it("l'arabe est réellement traduit (pas de recopie du français)", () => {
    const flat = flatten(ar as unknown as Tree);
    const same = Object.entries(flat).filter(([k, v]) => v === ref[k] && !/^\{\{|À Deux Pas$/.test(v));
    expect(same.map(([k]) => k).filter((k) => !k.endsWith("commentCount"))).toEqual([]);
  });
});
