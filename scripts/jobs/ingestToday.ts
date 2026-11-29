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
 * The logic lives in ingestTodayCore.ts.
 *
 * Environment:
 *   ARCHIVE_DIR     where to write (default: public/data/archive)
 *   INGEST_PUBLISH  `git` (default) or `none`
 *
 * Exit codes:
 *   0 — at least one edition written and published (per-edition fetch
 *       failures are listed in a "⚠" line first)
 *   1 — no editions published and no fetches failed (weekend/holiday), OR the
 *       git publish failed. A past date with no issue is recorded on the
 *       no-issue list and committed first; today is never recorded.
 *   2 — nothing written AND one or more fetches failed: tldr.tech couldn't be
 *       reached (blocked, rate-limited, offline), NOT a day without newsletters
 *
 * To fill several missing days at once, use backfill.ts instead.
 */

import { todayInChicago } from "../config/archive";
import { runIngestToday } from "./ingestTodayCore";

/** First argument if it's YYYY-MM-DD, otherwise today in Central time. */
function getDate(): string {
  const arg = process.argv[2];
  if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) return arg;
  return todayInChicago();
}

runIngestToday(getDate())
  .then((code) => process.exit(code))
  .catch((e) => { console.error(e); process.exit(1); });
