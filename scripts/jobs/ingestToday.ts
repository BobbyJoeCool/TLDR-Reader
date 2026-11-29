#!/usr/bin/env npx tsx
/**
 * ingestToday.ts
 *
 * CLI for archiving a single date (the daily job).
 *
 * Usage:
 *   npx tsx scripts/jobs/ingestToday.ts              # today (America/Chicago)
 *   npx tsx scripts/jobs/ingestToday.ts 2026-06-27   # a specific date
 *   npm run ingest                                    # alias in package.json
 *
 * Steps:
 *   1. Pick the date (argument, or today in Central time).
 *   2. ingestDate(): fetch → parse → write each edition, then the manifests.
 *   3. publish(): git add / commit / push the archive, unless INGEST_PUBLISH=none.
 *
 * Environment:
 *   ARCHIVE_DIR     where to write (default: public/data/archive)
 *   INGEST_PUBLISH  `git` (default) or `none`
 *
 * Exit codes:
 *   0 — at least one edition written and published (per-edition fetch
 *       failures are listed in a "⚠" line first)
 *   1 — no editions published and no fetches failed (weekend/holiday), OR the
 *       git publish failed
 *   2 — nothing written AND one or more fetches failed: tldr.tech couldn't be
 *       reached (blocked, rate-limited, offline), NOT a day without newsletters
 *
 * To fill several missing days at once, use backfill.ts instead.
 */

import { EDITIONS } from "../config/newsletters";
import { todayInChicago } from "../config/archive";
import { ingestDate } from "./ingestDate";
import { publish } from "./publish";

/** First argument if it's YYYY-MM-DD, otherwise today in Central time. */
function getDate(): string {
  const arg = process.argv[2];
  if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) return arg;
  return todayInChicago();
}

async function main() {
  const date = getDate();
  console.log(`\nScraping TLDR editions for ${date}...\n`);

  const result = await ingestDate(date);

  if (result.status === "failed") {
    console.log(
      `\nFETCH FAILED — ${result.failed.length} of ${EDITIONS.length} editions could not be retrieved ` +
      `(first error: ${result.failed[0].reason}). This is a connectivity/blocking problem, ` +
      `not a day without newsletters. Nothing written.`
    );
    process.exit(2);
  }
  if (result.status === "no-issue") {
    console.log("\nNo editions published — nothing written.");
    process.exit(1);
  }

  if (result.failed.length > 0) {
    console.log(`\n⚠ ${result.failed.length} edition(s) failed to fetch: ` +
      result.failed.map((f) => `${f.name} (${f.reason})`).join(", "));
  }
  console.log(`\nWrote manifest.json (${result.written.length} editions)`);
  console.log(`Updated manifest-${date.slice(0, 4)}.json`);

  try {
    const outcome = publish(`chore: update TLDR archive for ${date}`);
    if (outcome === "unchanged") console.log("\n✓ Archive already up to date — nothing to commit");
    if (outcome === "pushed") console.log("\n✓ Pushed to git");
    if (outcome === "skipped") console.log("\n✓ Written (INGEST_PUBLISH=none, no git)");
  } catch (e) {
    console.error("\n✗ Git push failed:", e);
    process.exit(1);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
