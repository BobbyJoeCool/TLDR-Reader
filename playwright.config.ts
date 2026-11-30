import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run against the Vite dev server. Dev mode signs in as a fake
 * user, and every test answers /data/archive/** from tests/fixtures/archive
 * and /api/** from an in-memory fake (see tests/e2e/helpers.ts), so nothing
 * here touches the live TLDR site or a real backend.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://localhost:5174",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npx vite --port 5174 --strictPort",
    url: "http://localhost:5174",
    reuseExistingServer: !process.env.CI,
  },
});
