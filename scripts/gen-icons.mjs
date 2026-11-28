// Génère les icônes PNG de la PWA à partir de public/favicon.svg (Chromium / Playwright).
// Usage : node scripts/gen-icons.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const svg = readFileSync(new URL("../public/favicon.svg", import.meta.url), "utf8");
const browser = await chromium.launch();
const page = await browser.newPage();
async function render(file, size, { maskable = false, mono = false } = {}) {
  const inner = maskable ? Math.round(size * 0.8) : size;
  let body = svg;
  if (mono) body = svg.replace(/fill="#[0-9A-Fa-f]{6}"/g, 'fill="#fff"').replace('<rect width="48" height="48" rx="14" fill="#fff"/>', "");
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;display:grid;place-items:center;width:${size}px;height:${size}px;background:${maskable ? "#28634F" : "transparent"}">
    <div style="width:${inner}px;height:${inner}px">${body.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
  writeFileSync(new URL(`../public/icons/${file}`, import.meta.url), await page.screenshot({ omitBackground: !maskable, type: "png" }));
}
await render("icon-192.png", 192);
await render("icon-512.png", 512);
await render("icon-maskable-512.png", 512, { maskable: true });
await render("apple-touch-icon.png", 180, { maskable: true });
await render("badge-72.png", 72, { mono: true });
await browser.close();
console.log("Icônes générées dans public/icons/");
