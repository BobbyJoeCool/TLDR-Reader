#!/usr/bin/env npx tsx
/**
 * backfill.ts
 *
 * CLI: find every weekday missing from the archive and fill it.
 *
 *   npm run backfill                          # every gap since the archive start
 *   npm run backfill -- --dry-run             # list gaps, fetch nothing
 *   npm run backfill -- --days 14             # only the last 14 days (the daily cron on Voyager)
 *   npm run backfill -- 2026-11-23 2026-11-24 # exactly these dates
 *
 * See backfillCore.ts for the rules and exit codes.
 */

import { parseArgs, runBackfill, UsageError, USAGE } from "./backfillCore";

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    if (e instanceof UsageError) { console.error(`${e.message}\n\n${USAGE}`); process.exit(64); }
    throw e;
  }
  if (opts === "help") { console.log(USAGE); return; }

  try {
    const report = await runBackfill(opts);
    process.exit(report.exitCode);
  } catch (e) {
    if (e instanceof UsageError) { console.error(`${e.message}\n\n${USAGE}`); process.exit(64); }
    throw e;
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
