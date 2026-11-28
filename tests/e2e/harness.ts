// Environnement de bout en bout : base locale réinitialisée, passerelle Supabase
// locale, build de l'application en mode test, serveur de prévisualisation, Chromium.
// Aucune requête ne sort vers Internet : tuiles et géocodage sont simulés.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

const require = createRequire(import.meta.url);

export const APP = "http://localhost:4173";
const GATEWAY = "http://127.0.0.1:54321";
const procs: ChildProcess[] = [];

async function waitFor(url: string, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url, { method: "OPTIONS" });
      if (r.status < 500) return;
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("timeout " + url);
}

export async function startStack(): Promise<string> {
  const dbUrl = execFileSync("bash", ["scripts/local-db.sh", "--reset"], { encoding: "utf8" }).trim().split("\n").pop()!;
  execFileSync("npx", ["vite", "build", "--outDir", "dist-e2e", "--emptyOutDir"], {
    stdio: "ignore",
    env: {
      ...process.env,
      NODE_ENV: "production",
      VITE_APP_ENV: "test",
      VITE_SUPABASE_URL: GATEWAY,
      VITE_SUPABASE_ANON_KEY: "dev-anon-key",
      VITE_TURNSTILE_SITE_KEY: "dev-bypass",
      VITE_TILE_URL: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      VITE_GEOCODER: "geopf",
    },
  });
  const gw = spawn("node", ["dev/gateway.ts"], { env: { ...process.env, ADP_DB_URL: dbUrl }, stdio: "ignore" });
  const pv = spawn("npx", ["vite", "preview", "--outDir", "dist-e2e", "--port", "4173", "--strictPort", "--host", "localhost"], { stdio: "ignore" });
  procs.push(gw, pv);
  await waitFor(`${GATEWAY}/functions/v1/api/health`);
  await waitFor(APP);
  return dbUrl;
}

export function stopStack() {
  for (const p of procs) p.kill("SIGTERM");
}

const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64");

export async function launch(): Promise<Browser> {
  return chromium.launch();
}

export async function newPage(browser: Browser, opts: { locale?: string; mobile?: boolean } = {}): Promise<{ ctx: BrowserContext; page: Page; external: string[] }> {
  const ctx = await browser.newContext({
    locale: opts.locale ?? "fr-FR",
    viewport: opts.mobile === false ? { width: 1280, height: 800 } : { width: 390, height: 844 },
    isMobile: opts.mobile !== false,
    hasTouch: opts.mobile !== false,
    serviceWorkers: "block",
    permissions: [],
  });
  const external: string[] = [];
  await ctx.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(APP) || url.startsWith(GATEWAY)) return route.continue();
    if (url.includes("tile.openstreetmap.org")) return route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX });
    if (url.startsWith("https://data.geopf.fr/geocodage/search")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ features: [{ geometry: { coordinates: [2.3522, 48.8566] }, properties: { city: "Paris", postcode: "75001" } }] }),
      });
    }
    external.push(url);
    return route.abort();
  });
  const page = await ctx.newPage();
  return { ctx, page, external };
}

/** Audit d'accessibilité axe-core (WCAG 2.x A/AA), injecté dans la page. */
export async function axe(page: Page): Promise<Array<{ id: string; impact: string | null; nodes: string[]; help: string }>> {
  await page.waitForTimeout(400); // fin des transitions de couleur (évite des mesures intermédiaires)
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  return page.evaluate(async () => {
    const w = window as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<{ violations: Array<{ id: string; impact: string | null; nodes: Array<{ target: string[]; failureSummary?: string }>; help: string }> }> } };
    const r = await w.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => `${n.target.join(" ")} — ${n.failureSummary ?? ""}`) }));
  });
}
