import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it } from "vitest";
import i18n from "../../src/i18n/index.ts";
import { NeedCard } from "../../src/components/NeedCard.tsx";
import type { PublicNeed } from "../../src/lib/api.ts";
import { groupNeeds } from "../../src/lib/needs.ts";

const base: PublicNeed = {
  need_id: "n1", report_id: "r1", category: "meal", status: "planned", cell_lat: 48.85, cell_lng: 2.35, precision_m: 1500,
  city_name: "Paris", beneficiaries: 2, comment: null, source: "citizen", association_name: null, needs_verification: true,
  verified: false, created_at: new Date().toISOString(), last_confirmed_at: new Date(Date.now() - 2 * 3600e3).toISOString(),
  expires_at: new Date(Date.now() + 10 * 3600e3).toISOString(), confirmations: 1, confirmed_by_association_at: null,
  planned_qty: 1, delivered_qty: 0, distance_km: 0.8, is_demo: false,
};

beforeAll(async () => {
  await i18n.changeLanguage("fr");
});

describe("carte d'un signalement", () => {
  it("affiche chaque besoin avec son propre statut, la dernière confirmation et l'alerte à vérifier", () => {
    const [group] = groupNeeds([base, { ...base, need_id: "n2", category: "blankets", status: "active", planned_qty: 0 }], "distance");
    render(<MemoryRouter><ul><NeedCard group={group!} /></ul></MemoryRouter>);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/b/r1");
    const items = within(link).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Couvertures");
    expect(items[0]).toHaveTextContent("Besoin actif");
    expect(items[1]).toHaveTextContent("Repas");
    expect(items[1]).toHaveTextContent("Aide prévue");
    expect(link).toHaveTextContent("Dernière confirmation : il y a 2 heures");
    expect(link).toHaveTextContent("Alerte à vérifier");
    expect(link).toHaveTextContent("Personnes estimées : 2");
  });

  it("signale clairement les données de démonstration", () => {
    const [group] = groupNeeds([{ ...base, is_demo: true }], "distance");
    render(<MemoryRouter><ul><NeedCard group={group!} /></ul></MemoryRouter>);
    expect(screen.getByText("Démonstration")).toBeInTheDocument();
  });

  it("trie par distance ou par confirmation récente", () => {
    const a = { ...base, report_id: "a", need_id: "a", distance_km: 3, last_confirmed_at: "2026-11-28T10:00:00Z" };
    const b = { ...base, report_id: "b", need_id: "b", distance_km: 1, last_confirmed_at: "2026-11-28T08:00:00Z" };
    expect(groupNeeds([a, b], "distance").map((g) => g.report_id)).toEqual(["b", "a"]);
    expect(groupNeeds([a, b], "recent").map((g) => g.report_id)).toEqual(["a", "b"]);
  });

  it("bascule le document en RTL pour l'arabe", async () => {
    await i18n.changeLanguage("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");
    await i18n.changeLanguage("fr");
    expect(document.documentElement.dir).toBe("ltr");
  });
});
