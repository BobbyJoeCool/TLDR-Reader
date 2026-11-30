import { test, expect } from "@playwright/test";
import { serveFixtureArchive, fakeUserApi, setToday, goTo } from "./helpers";

test.beforeEach(async ({ page }) => {
  await serveFixtureArchive(page);
  await fakeUserApi(page);
  await setToday(page, "2027-01-05");
  await page.goto("/");
  await goTo(page, "Archive");
});

test("opens a day from the current year", async ({ page }) => {
  await page.getByRole("button", { name: "2027-01-04" }).click();
  await expect(page.getByText("TLDR story 1 for 2027-01-04").first()).toBeVisible();
});

test("opens a day from the previous year's manifest", async ({ page }) => {
  await page.getByRole("button", { name: "Previous month" }).click();
  await page.getByRole("button", { name: "2026-12-29" }).click();
  await expect(page.getByText("TLDR story 1 for 2026-12-29").first()).toBeVisible();
});

test("a date with no edition can't be opened", async ({ page }) => {
  // Jan 2, 2027 is a Saturday: not in any manifest.
  await expect(page.getByRole("button", { name: "2027-01-02" })).toBeDisabled();
});
