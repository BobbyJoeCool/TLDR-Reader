import { test, expect, goTo } from "./helpers";
import type { Page, Locator } from "@playwright/test";

// #24: as a home-screen web app the page is drawn under the iPhone status bar
// (`viewport-fit=cover` + `black-translucent`), so every screen has to keep its
// content out of the safe-area insets. Chromium can emulate the insets that
// iOS reports, which makes env(safe-area-inset-*) real here.

// iPhone 15/16/17 Pro in portrait: Dynamic Island on top, home indicator below.
const INSETS = { top: 59, bottom: 34 };

test.skip(({ isMobile }) => !isMobile, "the bottom nav and full-bleed header are the phone layout");

async function emulateNotch(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: INSETS });
}

async function top(locator: Locator) {
  await locator.first().waitFor();
  const box = await locator.first().boundingBox();
  if (!box) throw new Error("element has no box");
  return box.y;
}

test.beforeEach(async ({ page }) => {
  await emulateNotch(page);
  await page.goto("/");
});

test("Home: the title clears the status bar", async ({ page }) => {
  expect(await top(page.locator(".landing-brand"))).toBeGreaterThanOrEqual(INSETS.top);
});

for (const screen of ["This Week", "Last Week", "Archive", "Reading List", "Saved Articles"] as const) {
  test(`${screen}: the brand bar clears the status bar and the content starts below it`, async ({ page }) => {
    await goTo(page, screen);
    // Measure the text inside, not the padded containers.
    expect(await top(page.locator(".mobile-brand-btn"))).toBeGreaterThanOrEqual(INSETS.top);
    const bar = (await page.locator(".mobile-brand-bar").boundingBox())!;
    const content = await top(page.locator(".week-label, .page-header-inner"));
    expect(content).toBeGreaterThanOrEqual(bar.y + bar.height);
    // ...and doesn't leave a second status-bar-sized gap under the bar.
    expect(content).toBeLessThan(bar.y + bar.height + INSETS.top);
  });
}

test("the bottom nav sits flush with the bottom of the screen", async ({ page }) => {
  const nav = page.locator(".bottom-nav");
  await nav.waitFor();
  const box = (await nav.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(Math.round(box.y + box.height)).toBe(viewport.height);
  // Its buttons stay above the home indicator.
  const item = (await nav.getByRole("button").first().boundingBox())!;
  expect(item.y + item.height).toBeLessThanOrEqual(viewport.height - INSETS.bottom);
});
