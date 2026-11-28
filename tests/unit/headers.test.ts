import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript sans déclarations de types
import { buildHeaders, origins } from "../../scripts/gen-headers.mjs";

describe("en-têtes de sécurité générés", () => {
  const h: string = buildHeaders({
    VITE_SUPABASE_URL: "https://abc.supabase.co",
    VITE_TILE_URL: "https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png",
    VITE_ADMIN_PATH: "/equipe",
  });

  it("CSP stricte : pas de script inline, Turnstile autorisé, domaines explicites", () => {
    const csp = h.split("\n").find((l) => l.includes("Content-Security-Policy"))!;
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com;");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-(inline|eval)/);
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co");
    expect(csp).toContain("https://a.tile.openstreetmap.fr https://b.tile.openstreetmap.fr");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  it("protège l'espace d'administration de l'indexation et du cache", () => {
    expect(h).toContain("/equipe*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store");
    expect(h).toContain("X-Frame-Options: DENY");
    expect(h).toContain("Strict-Transport-Security");
  });

  it("calcule les origines des modèles d'URL", () => {
    expect(origins("https://tile.openstreetmap.org/{z}/{x}/{y}.png")).toEqual(["https://tile.openstreetmap.org"]);
    expect(origins("")).toEqual([]);
  });
});
