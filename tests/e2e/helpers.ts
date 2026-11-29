import { test as base, type Page } from "@playwright/test";

/**
 * Every test signs in as its own fresh user (the server's dev sign-in reads
 * X-Dev-User and auto-creates that user), so reading lists don't leak
 * between tests running in parallel.
 */
export const test = base.extend<{}>({
  page: async ({ page }, use, testInfo) => {
    const id = `${testInfo.project.name}-${testInfo.testId}-${testInfo.retry}`.replace(/[^a-z0-9-]/gi, "").toLowerCase();
    await page.setExtraHTTPHeaders({ "x-dev-user": `e2e-${id}@test.local` });
    await use(page);
  },
});
export { expect } from "@playwright/test";

/** Freezes the browser clock at a moment in Central time (noon by default). */
export async function setToday(page: Page, isoDate: string, time = "12:00:00") {
  await page.clock.setFixedTime(new Date(`${isoDate}T${time}-06:00`));
}

const MOBILE_LABELS = {
  "This Week": "This Week",
  "Last Week": "Last Week",
  Archive: "Archive",
  "Reading List": "Reading",
  "Saved Articles": "Saved",
} as const;

/** Clicks a top-level navigation entry on either the desktop or mobile layout. */
export async function goTo(page: Page, label: keyof typeof MOBILE_LABELS) {
  // The nav renders only after /api/me answers; wait for whichever layout appears.
  await page.locator(".top-bar-nav, .bottom-nav").first().waitFor();
  const desktop = page.locator(".top-bar-nav").getByRole("button", { name: label });
  if (await desktop.isVisible().catch(() => false)) return desktop.click();
  return page.locator(".bottom-nav").getByRole("button", { name: MOBILE_LABELS[label], exact: true }).click();
}

/** Selects a weekday tab (desktop sidebar or mobile chip row). */
export async function pickDay(page: Page, day: "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday") {
  await page.locator(`[data-day="${day}"]:visible`).click();
}

/** The article card with this exact title. */
export function card(page: Page, title: string) {
  return page.locator(".article-card, .flagged-card, .saved-card").filter({ hasText: title }).first();
}
