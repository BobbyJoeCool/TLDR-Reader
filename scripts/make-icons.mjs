// Renders the app icon to the PNG sizes iOS and the web manifest need, and
// writes public/favicon.svg. Run once after changing the design:
//   node scripts/make-icons.mjs
// Uses Playwright's Chromium (already a dev dependency for E2E tests).
import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";

const BG = "#080B18"; // --bg in src/index.css
const FROM = "#A78BFA"; // --purple-lt
const TO = "#60A5FA"; // --blue-lt

/**
 * "TL;" over "DR". `rounded` gives the favicon its own corners; home-screen
 * icons are full-bleed squares because iOS and Android round them.
 * `scale` shrinks the text for the maskable icon's safe zone.
 */
export function iconSvg({ rounded = false, scale = 1 } = {}) {
  const size = 32 * scale;
  const off = (32 - size) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${FROM}"/><stop offset="1" stop-color="${TO}"/>
  </linearGradient></defs>
  <rect width="32" height="32"${rounded ? ' rx="7"' : ""} fill="${BG}"/>
  <g transform="translate(${off} ${off}) scale(${scale})" fill="url(#g)"
     font-family="Inter, -apple-system, 'Helvetica Neue', Arial, sans-serif" font-weight="800" font-size="12.5">
    <text x="7.2" y="14.5" letter-spacing="-0.3">TL;</text>
    <text x="7.2" y="26.5" letter-spacing="-0.3">DR</text>
  </g>
</svg>
`;
}

const outputs = [
  ["public/icons/apple-touch-icon.png", 180, {}],
  ["public/icons/icon-192.png", 192, {}],
  ["public/icons/icon-512.png", 512, {}],
  ["public/icons/icon-maskable-512.png", 512, { scale: 0.8 }], // Android's safe zone
];

if (import.meta.url === `file://${process.argv[1]}`) {
  await writeFile("public/favicon.svg", iconSvg({ rounded: true }));
  console.log("wrote public/favicon.svg");
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [file, size, opts] of outputs) {
    await page.setViewportSize({ width: size, height: size });
    const svg = iconSvg(opts).replace("<svg ", `<svg width="${size}" height="${size}" `);
    await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    await writeFile(file, await page.screenshot({ clip: { x: 0, y: 0, width: size, height: size } }));
    console.log("wrote", file);
  }
  await browser.close();
}
