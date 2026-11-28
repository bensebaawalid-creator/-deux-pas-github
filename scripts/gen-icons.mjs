// Génère les icônes PNG de la PWA à partir du logo vectoriel brand/logo-mark.svg.
// Usage : node scripts/gen-icons.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const mark = readFileSync(new URL("../brand/logo-mark.svg", import.meta.url), "utf8");
// Silhouette monochrome (badge de notification Android : seule la transparence compte).
const heart = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M32 58C29.8 53.6 11 39.6 8.6 27.4 6.8 17.6 12.4 8.6 21.6 8.6c4.6 0 8 2.4 10.4 5.8 2.4-3.4 5.8-5.8 10.4-5.8 9.2 0 14.8 9 13 18.8C53 39.6 34.2 53.6 32 58Z" fill="#fff"/></svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
async function render(file, size, { scale = 0.86, bg = "#FFFFFF", svg = mark, radius = 0 } = {}) {
  const inner = Math.round(size * scale);
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;display:grid;place-items:center;width:${size}px;height:${size}px;background:${bg};border-radius:${radius}px;overflow:hidden">
    ${svg.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}</body></html>`);
  writeFileSync(new URL(`../public/icons/${file}`, import.meta.url), await page.screenshot({ omitBackground: bg === "transparent", type: "png" }));
}
await render("icon-192.png", 192);
await render("icon-512.png", 512);
await render("icon-maskable-512.png", 512, { scale: 0.64 }); // zone de sécurité des icônes adaptatives
await render("apple-touch-icon.png", 180, { scale: 0.8 });
await render("badge-72.png", 72, { scale: 0.9, bg: "transparent", svg: heart });
await browser.close();
console.log("Icônes générées dans public/icons/");
