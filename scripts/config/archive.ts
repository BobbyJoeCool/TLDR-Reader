/**
 * archive.ts
 *
 * Where the archive lives and when it starts. Every writer and reader in
 * scripts/ asks this module, so one environment variable moves them all.
 */

import * as path from "path";

/**
 * First date in the archive. Backfill never fetches anything earlier.
 * Moving this earlier is the only change needed to extend the archive back.
 */
export const ARCHIVE_START = "2026-06-10";

/**
 * Absolute path to the archive root.
 *
 * `ARCHIVE_DIR` overrides it (used by tests, and by the Docker image on
 * Voyager, which writes to a mounted folder). It's read on every call, not
 * once at import, so a test can point it at a temp directory.
 * Default: the repository's `public/data/archive/`.
 */
export function getArchiveRoot(): string {
  const fromEnv = process.env.ARCHIVE_DIR;
  return fromEnv ? path.resolve(fromEnv) : path.resolve(__dirname, "../../public/data/archive");
}

/**
 * Today's date (YYYY-MM-DD) in America/Chicago, the time zone the daily job is
 * scheduled in. Using UTC would roll over to "tomorrow" at 6 or 7 PM Central.
 */
export function todayInChicago(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return now.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
}
