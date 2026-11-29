import { test, expect } from "@playwright/test";
import { serveFixtureArchive, fakeUserApi, setToday, goTo, pickDay } from "./helpers";

// Fixture archive: manifest-2026 holds weeks of Dec 21 and Dec 28 (Mon–Thu);
// manifest-2027 holds Fri Jan 1 (still in the Dec 28 week) and the week of Jan 4.

test.beforeEach(async ({ page }) => {
  await serveFixtureArchive(page);
  await fakeUserApi(page);
});

test("This Week shows the first week of the new year in January", async ({ page }) => {
  await setToday(page, "2027-01-05");
  await page.goto("/");
  await goTo(page, "This Week");

  await expect(page.locator('[data-day]:visible')).toHaveCount(2);
  await expect(page.getByText("TLDR story 1 for 2027-01-05").first()).toBeVisible();
  await pickDay(page, "Monday");
  await expect(page.getByText("TLDR story 1 for 2027-01-04").first()).toBeVisible();
});

test("Last Week joins the days of a week split across two year files", async ({ page }) => {
  await setToday(page, "2027-01-05");
  await page.goto("/");
  await goTo(page, "Last Week");

  // Mon–Thu come from manifest-2026, Friday Jan 1 from manifest-2027.
  await expect(page.locator('[data-day]:visible')).toHaveCount(5);
  await pickDay(page, "Friday");
  await expect(page.getByText("TLDR story 1 for 2027-01-01").first()).toBeVisible();
  await pickDay(page, "Thursday");
  await expect(page.getByText("TLDR story 1 for 2026-12-31").first()).toBeVisible();
});

test("in December, This Week reads the current year's manifest", async ({ page }) => {
  await setToday(page, "2026-12-30");
  await page.goto("/");
  await goTo(page, "This Week");

  // Mon–Thu; Friday Jan 1 lives in next year's manifest and isn't published yet.
  await expect(page.locator('[data-day]:visible')).toHaveCount(4);
  await expect(page.getByText("TLDR story 1 for 2026-12-30").first()).toBeVisible();
});

test("with no manifests at all, This Week shows the empty state", async ({ page }) => {
  await page.route("**/data/archive/manifest-*.json", (route) => route.fulfill({ status: 404, body: "" }));
  await setToday(page, "2027-01-05");
  await page.goto("/");
  await goTo(page, "This Week");

  await expect(page.getByText("No articles yet")).toBeVisible();
});
