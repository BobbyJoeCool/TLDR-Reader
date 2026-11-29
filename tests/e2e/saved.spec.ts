import { test, expect, setToday, goTo, card } from "./helpers";

test.beforeEach(async ({ page }) => {
  await setToday(page, "2027-01-05");
  await page.goto("/");
});

test("save an article, find it in Saved Articles, unsave it", async ({ page }) => {
  await goTo(page, "This Week");
  const title = "TLDR AI story 1 for 2027-01-05";
  await card(page, title).getByRole("button", { name: "Save article" }).click();
  await expect(card(page, title).getByRole("button", { name: "Remove from saved articles" })).toBeVisible();

  await goTo(page, "Saved Articles");
  const saved = card(page, title);
  await expect(saved).toBeVisible();

  await saved.getByRole("button", { name: "Remove from saved articles" }).click();
  await expect(page.getByText("No saved articles yet")).toBeVisible();
});

test("a save survives a reload", async ({ page }) => {
  await goTo(page, "This Week");
  const title = "TLDR story 2 for 2027-01-05";
  await card(page, title).getByRole("button", { name: "Save article" }).click();
  await expect(card(page, title).getByRole("button", { name: "Remove from saved articles" })).toBeVisible();

  await page.reload();
  await goTo(page, "Saved Articles");
  await expect(card(page, title)).toBeVisible();
});

test("Saved Articles shows its error state when the API fails", async ({ page }) => {
  await page.route("**/api/savedarticles", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.reload();
  await goTo(page, "Saved Articles");
  await expect(page.getByText("Failed to load saved articles. Please refresh.")).toBeVisible();
});
