/**
 * config.ts
 *
 * Reads and checks the server's environment once at startup. Anything that
 * would make the server unsafe or useless stops it here with a clear message,
 * instead of failing on the first request.
 */

import * as path from "path";

export type AuthMode = "access" | "dev";

export interface Config {
  port: number;
  authMode: AuthMode;
  /** e.g. https://bobbyjoecool.cloudflareaccess.com (access mode only). */
  teamDomain?: string;
  /** The Access application's AUD tag (access mode only). */
  audience?: string;
  /** Email used for every request in dev mode (unless X-Dev-User overrides it). */
  devUserEmail: string;
  /** Postgres URL. Optional in dev mode: without it the server uses PGlite. */
  databaseUrl?: string;
  /** Folder for an on-disk PGlite database in dev mode; in-memory if unset. */
  pgliteDir?: string;
  /** Gets the admin role and an active account when migrations run. */
  adminEmail?: string;
  archiveDir: string;
  distDir: string;
}

export class ConfigError extends Error {}

const repoRoot = path.resolve(__dirname, "..");

/** Builds the config from environment variables. Throws ConfigError when something's wrong. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const authMode = (env.AUTH_MODE ?? "access") as AuthMode;
  if (authMode !== "access" && authMode !== "dev") {
    throw new ConfigError(`AUTH_MODE must be "access" or "dev", got "${env.AUTH_MODE}"`);
  }

  // The dev bypass signs everyone in as a fake user. It must never run in production.
  if (authMode === "dev" && env.NODE_ENV === "production") {
    throw new ConfigError("Refusing to start: AUTH_MODE=dev is not allowed when NODE_ENV=production");
  }

  const config: Config = {
    port: Number(env.PORT ?? 3000),
    authMode,
    devUserEmail: (env.DEV_USER_EMAIL ?? "dev@local.test").toLowerCase(),
    databaseUrl: env.DATABASE_URL || undefined,
    pgliteDir: env.PGLITE_DIR || undefined,
    adminEmail: env.ADMIN_EMAIL ? env.ADMIN_EMAIL.trim().toLowerCase() : undefined,
    archiveDir: path.resolve(env.ARCHIVE_DIR ?? path.join(repoRoot, "public/data/archive")),
    distDir: path.resolve(env.DIST_DIR ?? path.join(repoRoot, "dist")),
  };

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new ConfigError(`PORT must be a port number, got "${env.PORT}"`);
  }

  if (authMode === "access") {
    const team = env.CF_ACCESS_TEAM_DOMAIN?.trim().replace(/\/+$/, "");
    const aud = env.CF_ACCESS_AUD?.trim();
    if (!team || !aud) {
      throw new ConfigError("CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are required when AUTH_MODE=access");
    }
    if (!/^https:\/\/[^/]+$/.test(team)) {
      throw new ConfigError(`CF_ACCESS_TEAM_DOMAIN must look like https://<team>.cloudflareaccess.com, got "${team}"`);
    }
    if (team.includes("BOB-SUPPLIES") || aud.includes("BOB-SUPPLIES")) {
      throw new ConfigError("CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD still hold placeholder values");
    }
    config.teamDomain = team;
    config.audience = aud;
  }

  if (!config.databaseUrl && (authMode !== "dev" || env.NODE_ENV === "production")) {
    throw new ConfigError("DATABASE_URL is required (only dev mode may run without it, on PGlite)");
  }

  return config;
}
