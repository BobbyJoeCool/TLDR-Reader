import { test, expect } from "./helpers";

// #21: what Safari's Add to Home Screen and Android's install read.

test("the page advertises the home-screen icon, title and manifest", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/icons/apple-touch-icon.png");
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "TLDR");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("crossorigin", "use-credentials");
});

test("the server delivers the manifest and every icon it lists", async ({ page }) => {
  await page.goto("/");
  const res = await page.request.get("/manifest.webmanifest");
  expect(res.status()).toBe(200);
  const manifest = await res.json();
  expect(manifest.short_name).toBe("TLDR");
  for (const src of [...manifest.icons.map((i: { src: string }) => i.src), "icons/apple-touch-icon.png", "favicon.svg"]) {
    const icon = await page.request.get(`/${src}`);
    expect(icon.status(), src).toBe(200);
    expect(icon.headers()["content-type"], src).toMatch(/^image\/(png|svg\+xml)/);
  }
});
