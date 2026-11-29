import { test, expect } from "./helpers";

test("a signed-in user sees the landing page with their name", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-dev-user": "jane.doe@test.local" });
  await page.goto("/");
  await expect(page.getByText(/Good (morning|afternoon|evening), Jane\./)).toBeVisible();
});

test("someone who isn't invited is told to ask for an invite", async ({ page }) => {
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 403, json: { error: "not-invited", message: "Your account isn't active. Ask Bob for an invite." } }));
  await page.goto("/");
  await expect(page.getByText("Not invited yet")).toBeVisible();
  await expect(page.getByText("Your account isn’t active. Ask Bob for an invite.")).toBeVisible();
});

test("a disabled user is told their access is off", async ({ page }) => {
  await page.route("**/api/me", (route) => route.fulfill({ status: 403, json: { error: "disabled" } }));
  await page.goto("/");
  await expect(page.getByText("Access turned off")).toBeVisible();
});

test("an unreachable server shows a retry", async ({ page }) => {
  await page.route("**/api/me", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("sign out goes to Cloudflare Access's logout", async ({ page }) => {
  await page.route("**/cdn-cgi/access/logout", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<p>logged out</p>" }));
  await page.goto("/");
  await page.getByTitle("Sign out").click();
  await expect(page).toHaveURL(/\/cdn-cgi\/access\/logout$/);
});
