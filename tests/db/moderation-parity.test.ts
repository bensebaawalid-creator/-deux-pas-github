// Le contrôle serveur (SQL, autoritaire) et le contrôle client (TypeScript)
// doivent produire exactement les mêmes motifs, et la migration doit être à jour.
import { execFileSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { analyzeText } from "../../supabase/functions/_shared/moderation.ts";
import { MODERATION_CASES } from "../fixtures/moderation-cases.ts";
import { connect } from "./helpers.ts";

const sql = connect();
afterAll(() => sql.end());

describe("parité de la modération client / serveur", () => {
  it("la migration SQL des règles est générée à partir de la source TypeScript", () => {
    expect(() => execFileSync("node", ["scripts/gen-moderation-sql.mjs", "--check"], { stdio: "pipe" })).not.toThrow();
  });

  it.each(MODERATION_CASES)("« $text »", async ({ text, flags }) => {
    const [row] = await sql.unsafe(`select app.text_flags($1) f, app.text_blocked($1) b`, [text]);
    expect(row!.f).toEqual(flags);
    expect(row!.f).toEqual(analyzeText(text).flags);
    expect(row!.b).toBe(analyzeText(text).blocked);
  });
});
