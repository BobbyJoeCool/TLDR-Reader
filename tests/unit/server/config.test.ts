import { describe, it, expect } from "vitest";
import * as path from "path";
import { loadConfig, ConfigError } from "../../../server/config";

const access = {
  AUTH_MODE: "access",
  CF_ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com/",
  CF_ACCESS_AUD: "abc123",
  DATABASE_URL: "postgres://x",
};

describe("loadConfig", () => {
  it("refuses dev auth in production", () => {
    expect(() => loadConfig({ AUTH_MODE: "dev", NODE_ENV: "production", DATABASE_URL: "postgres://x" }))
      .toThrow(/AUTH_MODE=dev is not allowed when NODE_ENV=production/);
  });

  it("defaults to access mode and requires the Cloudflare settings", () => {
    expect(() => loadConfig({ DATABASE_URL: "postgres://x" })).toThrow(/CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are required/);
  });

  it("accepts access mode and trims a trailing slash from the team domain", () => {
    const c = loadConfig(access);
    expect(c.authMode).toBe("access");
    expect(c.teamDomain).toBe("https://team.cloudflareaccess.com");
    expect(c.audience).toBe("abc123");
  });

  it.each([
    [{ CF_ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com" }, /must look like https/],
    [{ CF_ACCESS_TEAM_DOMAIN: "https://BOB-SUPPLIES-TEAM-NAME.cloudflareaccess.com" }, /placeholder/],
    [{ CF_ACCESS_AUD: "BOB-SUPPLIES-AUD-TAG" }, /placeholder/],
    [{ AUTH_MODE: "none" }, /AUTH_MODE must be/],
    [{ PORT: "99999" }, /PORT must be/],
    [{ DATABASE_URL: "" }, /DATABASE_URL is required/],
  ])("rejects %j", (override, msg) => {
    expect(() => loadConfig({ ...access, ...override })).toThrow(msg);
    expect(() => loadConfig({ ...access, ...override })).toThrow(ConfigError);
  });

  it("lets dev mode run without a database URL (PGlite)", () => {
    const c = loadConfig({ AUTH_MODE: "dev" });
    expect(c.databaseUrl).toBeUndefined();
    expect(c.devUserEmail).toBe("dev@local.test");
  });

  it("lowercases ADMIN_EMAIL and resolves folders", () => {
    const c = loadConfig({ ...access, ADMIN_EMAIL: " Bob@Example.COM ", ARCHIVE_DIR: "/data/archive" });
    expect(c.adminEmail).toBe("bob@example.com");
    expect(c.archiveDir).toBe("/data/archive");
    expect(c.distDir).toBe(path.resolve(__dirname, "../../../dist"));
  });
});
