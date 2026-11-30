import { test, expect } from "@playwright/test";
import { serveFixtureArchive, setToday, goTo } from "./helpers";

test("the Reading List shows its error state when the API fails", async ({ page }) => {
  await serveFixtureArchive(page);
  await page.route("**/api/savedarticles", (route) => route.fulfill({ json: { saved: [] } }));
  await page.route("**/api/userstate", (route) => route.fulfill({ status: 500, body: "{}" }));
  await setToday(page, "2027-01-05");
  await page.goto("/");
  await goTo(page, "Reading List");

  await expect(page.getByText("Failed to load your reading list. Please refresh.")).toBeVisible();
});
