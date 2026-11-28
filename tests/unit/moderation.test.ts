import { describe, expect, it } from "vitest";
import { analyzeText, normalizeText } from "../../supabase/functions/_shared/moderation.ts";
import { MODERATION_CASES } from "../fixtures/moderation-cases.ts";

describe("modération automatique (client)", () => {
  it.each(MODERATION_CASES)("« $text » → $flags", ({ text, flags }) => {
    expect(analyzeText(text).flags).toEqual(flags);
  });

  it("bloque les coordonnées et met en revue les contenus à risque", () => {
    expect(analyzeText("06 12 34 56 78")).toMatchObject({ blocked: true, needsReview: false });
    expect(analyzeText("Il s'appelle Karim")).toMatchObject({ blocked: false, needsReview: true });
    expect(analyzeText("Près de la gare")).toMatchObject({ blocked: false, needsReview: false });
  });

  it("normalise accents, casse, chiffres arabes et espaces", () => {
    expect(normalizeText("ÉtÉ  À\tParis ٣")).toBe("ete a paris 3");
    expect(normalizeText("s’appelle")).toBe("s'appelle");
  });
});
