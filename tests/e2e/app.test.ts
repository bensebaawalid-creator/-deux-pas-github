// Parcours utilisateurs réels dans Chromium, contre la base locale et le vrai code serveur.
import postgres from "postgres";
import type { Browser, Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APP, axe, launch, newPage, startStack, stopStack } from "./harness.ts";

let browser: Browser;
let sql: postgres.Sql;

beforeAll(async () => {
  const dbUrl = await startStack();
  sql = postgres(dbUrl, { max: 2, onnotice: () => {} });
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  await sql?.end();
  stopStack();
});

// Le panneau existe en version ordinateur et mobile : on ne vise que l'élément visible.
const visible = <T extends { filter: (o: { visible: boolean }) => T; first: () => T }>(l: T) => l.filter({ visible: true }).first();

async function searchParis(page: Page) {
  const box = visible(page.getByRole("combobox", { name: "Rechercher une ville ou un code postal" }));
  await box.fill("Paris");
  await page.getByRole("option", { name: /Paris/ }).first().click();
}

describe("parcours citoyen", () => {
  it("l'accueil présente le concept et les deux actions principales, sans inscription", async () => {
    const { page, external } = await newPage(browser);
    await page.goto(APP);
    await visible(page.getByText("La solidarité près de chez toi.")).waitFor();
    await visible(page.getByRole("button", { name: "Trouver où aider" })).waitFor();
    await visible(page.getByRole("button", { name: "Signaler un besoin" })).waitFor();
    await visible(page.getByRole("link", { name: "Urgences" })).waitFor();
    expect(await page.locator(".leaflet-container").count()).toBe(1);
    expect(external).toEqual([]);
    const v = await axe(page);
    expect(v, JSON.stringify(v, null, 1)).toEqual([]);
    await page.context().close();
  });

  it("signale un besoin en quelques gestes ; la position exacte ne quitte pas l'appareil", async () => {
    const { page } = await newPage(browser);
    await page.goto(APP);
    await searchParis(page);
    // Navigation interne (bouton « + ») : la zone recherchée est conservée.
    await visible(page.getByRole("link", { name: "Signaler un besoin" })).click();
    await page.getByRole("heading", { name: "Signaler un besoin" }).waitFor();
    await page.locator(".leaflet-container").waitFor();
    const sent: Array<Record<string, unknown>> = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/functions/v1/api/reports")) sent.push(JSON.parse(r.postData() ?? "{}"));
    });
    // Soumission vide : erreurs claires
    await page.getByRole("button", { name: "Publier le signalement" }).click();
    expect(await page.getByText("Choisissez une zone sur la carte.").isVisible()).toBe(true);
    expect(await page.getByText("Choisissez au moins un type de besoin.").isVisible()).toBe(true);
    // Zone + deux besoins
    const map = page.locator(".leaflet-container");
    const box = (await map.boundingBox())!;
    await map.click({ position: { x: box.width / 2 + 7, y: box.height / 2 + 3 } });
    await page.getByText(/Zone choisie/).waitFor();
    await page.getByText("Repas", { exact: true }).click();
    await page.getByText("Couvertures", { exact: true }).click();
    const v = await axe(page);
    expect(v, JSON.stringify(v, null, 1)).toEqual([]);
    await page.getByRole("button", { name: "Publier le signalement" }).click();
    await page.getByText("Merci, c'est signalé").waitFor();
    expect(await page.getByText("Le besoin est visible sur la carte.").isVisible()).toBe(true);
    // Coordonnées envoyées = centre de maille (identique à l'arrondi serveur), jamais le clic brut
    expect(sent).toHaveLength(1);
    const [cell] = await sql`select * from app.snap(${sent[0]!.lat as number}, ${sent[0]!.lng as number}, 1500)`;
    expect(cell!.lat).toBeCloseTo(sent[0]!.lat as number, 6);
    expect(cell!.lng).toBeCloseTo(sent[0]!.lng as number, 6);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("adp-actions") ?? "[]"));
    expect(stored).toHaveLength(1);
    expect(stored[0].token).toMatch(/^r_/);
    await page.context().close();
  });

  it("un commentaire contenant un numéro de téléphone est bloqué avant l'envoi", async () => {
    const { page } = await newPage(browser);
    await page.goto(`${APP}/signaler`);
    await page.getByText("Ajouter des précisions (facultatif)").click();
    await page.getByLabel("Repère public (facultatif)").fill("appelez le 06 12 34 56 78");
    expect(await page.getByText("Retirez les coordonnées").isVisible()).toBe(true);
    expect(await page.getByRole("button", { name: "Publier le signalement" }).isDisabled()).toBe(true);
    await page.getByLabel("Repère public (facultatif)").fill("Il s'appelle Marc");
    expect(await page.getByText("Votre texte semble contenir : un nom").isVisible()).toBe(true);
    await page.context().close();
  });

  it("trouve le besoin, déclare une aide sur le repas : la couverture reste active", async () => {
    const { page } = await newPage(browser);
    await page.goto(APP);
    await searchParis(page);
    const card = visible(page.getByRole("link", { name: /Repas/ }));
    await card.waitFor();
    await visible(page.getByText("Besoins dans la zone : 2")).waitFor();
    await card.click();
    await page.getByText("Pour protéger la personne").waitFor();
    expect(await page.getByText("Alerte à vérifier").isVisible()).toBe(true);
    const v = await axe(page);
    expect(v, JSON.stringify(v, null, 1)).toEqual([]);
    await page.getByRole("button", { name: "J'apporte de l'aide" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Apporter de l'aide" });
    await dialog.getByLabel("Repas").check();
    await dialog.getByRole("button", { name: "Valider" }).click();
    await dialog.getByText("Merci ! Le besoin est indiqué « Aide prévue »").waitFor();
    await dialog.getByRole("button", { name: "Fermer" }).first().click();
    await page.getByText("Aide prévue").first().waitFor();
    const rows = await sql`select category, status from app.needs order by category`;
    expect(rows).toEqual([{ category: "blankets", status: "active" }, { category: "meal", status: "planned" }]);
    // Mes actions : confirmer l'aide apportée
    await page.goto(`${APP}/mes-actions`);
    await page.getByRole("button", { name: "Aide apportée" }).click();
    await page.getByText("Aide déclarée apportée").waitFor();
    expect((await sql`select status from app.needs where category = 'meal'`)[0]!.status).toBe("delivered");
    await page.context().close();
  });

  it("une demande de retrait sans compte masque immédiatement le besoin", async () => {
    const { page } = await newPage(browser);
    await page.goto(APP);
    await searchParis(page);
    await visible(page.getByRole("link", { name: /Couvertures/ })).click();
    await page.getByRole("button", { name: "Signaler un problème" }).click();
    const dialog = page.getByRole("dialog", { name: "Signaler un problème" });
    await dialog.getByText("Je suis la personne concernée et je demande le retrait").click();
    await dialog.getByRole("button", { name: "Envoyer" }).click();
    await dialog.getByText("Le besoin est masqué en attendant une vérification humaine.").waitFor();
    const [r] = await sql`select moderation from app.reports`;
    expect(r!.moderation).toBe("pending");
    await dialog.getByRole("button", { name: "Fermer" }).first().click();
    await page.getByText("Ce besoin n'est plus disponible").waitFor();
    await page.context().close();
  });
});

describe("langues, urgences, accessibilité", () => {
  it("détecte la langue du navigateur et passe en RTL pour l'arabe", async () => {
    const { page } = await newPage(browser, { locale: "ar-MA" });
    await page.goto(APP);
    await visible(page.getByText("التضامن بالقرب منك.")).waitFor();
    expect(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir])).toEqual(["ar", "rtl"]);
    const v = await axe(page);
    expect(v, JSON.stringify(v, null, 1)).toEqual([]);
    await page.context().close();
  });

  it("change de langue manuellement (ukrainien) et mémorise le choix", async () => {
    const { page } = await newPage(browser);
    await page.goto(`${APP}/parametres`);
    await page.getByLabel("Langue").selectOption("uk");
    await page.getByRole("heading", { name: "Налаштування" }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Налаштування" }).waitFor();
    expect(await page.evaluate(() => document.documentElement.dir)).toBe("ltr");
    await page.context().close();
  });

  it("la page urgences propose les quatre numéros cliquables et le lien officiel du 114", async () => {
    const { page } = await newPage(browser);
    await page.goto(`${APP}/urgences`);
    await page.getByRole("heading", { name: "Urgences" }).waitFor();
    for (const n of ["115", "15", "112", "114"]) {
      expect(await page.locator(`a[href="tel:${n}"]`).count()).toBe(1);
    }
    expect(await page.locator('a[href="sms:114"]').count()).toBe(1);
    expect(await page.locator('a[href="https://www.info.urgence114.fr/"]').count()).toBe(1);
    expect(await page.getByText("ne remplace pas les services de secours").isVisible()).toBe(true);
    const v = await axe(page);
    expect(v, JSON.stringify(v, null, 1)).toEqual([]);
    await page.context().close();
  });

  it("les statistiques affichent uniquement des chiffres réels", async () => {
    const { page } = await newPage(browser, { mobile: false });
    await page.goto(`${APP}/statistiques`);
    await page.getByText("Repas déclarés distribués").waitFor();
    const stats = (await sql`select public.public_stats() s`)[0]!.s as Record<string, number>;
    const text = await page.locator("dl").innerText();
    expect(text).toContain(String(stats.meals_declared));
    expect(text).toContain(String(stats.active_needs));
    await page.context().close();
  });

  it("navigation au clavier : lien d'évitement et bouton principal atteignables", async () => {
    const { page } = await newPage(browser, { mobile: false });
    await page.goto(APP);
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Aller au contenu");
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("main");
    await page.context().close();
  });

  it("l'espace d'administration n'est pas lié publiquement et refuse sans Supabase Auth", async () => {
    const { page } = await newPage(browser);
    await page.goto(`${APP}/plus`);
    await page.getByRole("link", { name: "Statistiques" }).waitFor();
    const hrefs = await page.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(hrefs).not.toContain("/equipe");
    await page.goto(`${APP}/equipe`);
    await page.getByRole("heading", { name: "Administration" }).waitFor();
    expect(await page.locator('meta[name="robots"]').getAttribute("content")).toBe("noindex, nofollow");
    await page.context().close();
  });
});
