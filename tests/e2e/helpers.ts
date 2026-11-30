import type { Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const FIXTURE_ARCHIVE = path.resolve(__dirname, "../fixtures/archive");

/**
 * Serves /data/archive/** from tests/fixtures/archive. Unknown files get a
 * 404, the same as a missing file on the real static host.
 */
export async function serveFixtureArchive(page: Page) {
  await page.route("**/data/archive/**", async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/data\/archive\//, "");
    const file = path.join(FIXTURE_ARCHIVE, rel);
    if (!file.startsWith(FIXTURE_ARCHIVE) || !fs.existsSync(file)) {
      return route.fulfill({ status: 404, body: "not found" });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: fs.readFileSync(file, "utf8") });
  });
}

/**
 * In-memory stand-in for the reading-list and saved-articles API, so flag and
 * save state persists for the length of one test.
 */
export async function fakeUserApi(page: Page) {
  const flagged: any[] = [];
  const saved: any[] = [];
  await page.route("**/api/userstate", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      if (body.action === "flag") flagged.push({ ...body.article, isRead: false });
      if (body.action === "unflag") flagged.splice(flagged.findIndex((a) => a.url === body.url), 1);
      if (body.action === "read") {
        const a = flagged.find((x) => x.url === body.url);
        if (a) a.isRead = body.isRead;
      }
    }
    return route.fulfill({ json: { flagged } });
  });
  await page.route("**/api/savedarticles", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      if (body.action === "save") saved.push({ ...body.article, savedAt: new Date().toISOString() });
      if (body.action === "unsave") saved.splice(saved.findIndex((a) => a.url === body.url), 1);
    }
    return route.fulfill({ json: { saved } });
  });
}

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
  const desktop = page.locator(".top-bar-nav").getByRole("button", { name: label });
  if (await desktop.isVisible().catch(() => false)) return desktop.click();
  return page.locator(".bottom-nav").getByRole("button", { name: MOBILE_LABELS[label], exact: true }).click();
}

/** Selects a weekday tab (desktop sidebar or mobile chip row). */
export async function pickDay(page: Page, day: "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday") {
  await page.locator(`[data-day="${day}"]:visible`).click();
}
