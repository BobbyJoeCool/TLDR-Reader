import { test, expect, setToday, goTo, card } from "./helpers";

// Runs against the real API and database: what's flagged here is stored in
// Postgres (PGlite) for this test's own user.

test.beforeEach(async ({ page }) => {
  await setToday(page, "2027-01-05");
  await page.goto("/");
});

test("flag an article, read it in the Reading List, mark it read, remove it", async ({ page }) => {
  await goTo(page, "This Week");
  const title = "TLDR AI story 2 for 2027-01-05";
  await card(page, title).getByRole("button", { name: "Add to reading list" }).click();
  await expect(card(page, title).getByRole("button", { name: "Remove from reading list" })).toBeVisible();

  await goTo(page, "Reading List");
  const flagged = card(page, title);
  await expect(flagged).toBeVisible();

  await flagged.getByRole("button", { name: "Mark as read" }).click();
  await expect(flagged.getByRole("button", { name: "Mark as unread" })).toBeVisible();

  await flagged.getByRole("button", { name: "Remove from reading list" }).click();
  await expect(page.getByText(title)).toHaveCount(0);
});

test("a flag survives a page reload (it's stored on the server)", async ({ page }) => {
  await goTo(page, "This Week");
  const title = "TLDR story 1 for 2027-01-05";
  await card(page, title).getByRole("button", { name: "Add to reading list" }).click();
  await expect(card(page, title).getByRole("button", { name: "Remove from reading list" })).toBeVisible();

  await page.reload();
  await goTo(page, "Reading List");
  await expect(card(page, title)).toBeVisible();
});

test("read state survives a reload", async ({ page }) => {
  await goTo(page, "This Week");
  const title = "TLDR story 2 for 2027-01-05";
  await card(page, title).getByRole("button", { name: "Add to reading list" }).click();
  await goTo(page, "Reading List");
  await card(page, title).getByRole("button", { name: "Mark as read" }).click();
  await expect(card(page, title).getByRole("button", { name: "Mark as unread" })).toBeVisible();

  await page.reload();
  await goTo(page, "Reading List");
  await expect(card(page, title).getByRole("button", { name: "Mark as unread" })).toBeVisible();
});

test("the Reading List shows its error state when the API fails", async ({ page }) => {
  await page.route("**/api/userstate", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.reload();
  await goTo(page, "Reading List");
  await expect(page.getByText("Failed to load your reading list. Please refresh.")).toBeVisible();
});
