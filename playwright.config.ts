import { defineConfig, devices } from "@playwright/test";

/**
 * E2E runs the real stack: a production build of the React app served by the
 * Express server in dev sign-in mode, on an in-memory PGlite database, with
 * the archive read from tests/fixtures/archive. Nothing touches the live TLDR
 * site, Cloudflare or a real database. Each test signs in as its own user
 * (X-Dev-User header, see helpers.ts), so tests can run in parallel.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://localhost:5175",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npx vite build --logLevel warn && npx tsx server/index.ts",
    url: "http://localhost:5175/healthz",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      AUTH_MODE: "dev",
      NODE_ENV: "test",
      PORT: "5175",
      ARCHIVE_DIR: "tests/fixtures/archive",
      DIST_DIR: "dist",
      DATABASE_URL: "",
    },
  },
});
