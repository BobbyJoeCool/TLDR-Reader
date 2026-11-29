import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Unit tests only; E2E lives in tests/e2e and runs under Playwright.
// Files that need a browser-like DOM opt in with `// @vitest-environment jsdom`.
export default defineConfig({
  plugins: [react()],
  test: {
    include: ["tests/unit/**/*.test.{js,jsx,ts,tsx}"],
    environment: "node",
    restoreMocks: true,
  },
});
