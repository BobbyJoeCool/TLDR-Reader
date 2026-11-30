/**
 * ingestTodayCore.ts
 *
 * The daily job for one date: ingestDate() then publish(). The CLI wrapper is
 * ingestToday.ts; everything testable lives here.
 *
 * Exit codes:
 *   0 — at least one edition written and published (per-edition fetch
 *       failures are listed in a "⚠" line first)
 *   1 — no editions published and no fetches failed (weekend/holiday; the log
 *       says "No editions published"), OR the git publish failed, OR the
 *       checkout isn't on main (checked before fetching). A past date
 *       is recorded on the no-issue list and that record is published first.
 *   2 — nothing written AND one or more fetches failed: tldr.tech couldn't be
 *       reached (blocked, rate-limited, offline), NOT a day without newsletters
 */

import { EDITIONS } from "../config/newsletters";
import { ingestDate, type IngestDeps, type IngestResult } from "./ingestDate";
import { publish as realPublish, assertCanPublish, type PublishOutcome } from "./publish";

export interface IngestTodayDeps extends IngestDeps {
  ingest?: (date: string, deps: IngestDeps) => Promise<IngestResult>;
  publish?: (message: string) => PublishOutcome;
  /** Throws if publishing can't work here (wrong branch). Runs before any fetch. */
  checkPublish?: () => void;
}

export async function runIngestToday(date: string, deps: IngestTodayDeps = {}): Promise<0 | 1 | 2> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const ingest = deps.ingest ?? ingestDate;
  const doPublish = deps.publish ?? ((m: string) => realPublish(m));

  try {
    (deps.checkPublish ?? (() => assertCanPublish()))();
  } catch (e) {
    log(`\n✗ ${(e as Error).message}\nNothing fetched.`);
    return 1;
  }

  log(`\nScraping TLDR editions for ${date}...\n`);
  const result = await ingest(date, { fetchIssue: deps.fetchIssue, sleep: deps.sleep, log });

  if (result.status === "failed") {
    log(
      `\nFETCH FAILED — ${result.failed.length} of ${EDITIONS.length} editions could not be retrieved ` +
      `(first error: ${result.failed[0].reason}). This is a connectivity/blocking problem, ` +
      `not a day without newsletters. Nothing written.`
    );
    return 2;
  }
  if (result.status === "no-issue") {
    // Commit the new no-issue entry so later backfills skip this day. The
    // "No editions published" line comes only after a successful publish: the
    // workflow reads it as a quiet day, which a failed push isn't.
    if (result.recorded) {
      try {
        doPublish(`chore: record TLDR no-issue day ${date}`);
      } catch (e) {
        log(`\n✗ Git push failed: ${(e as Error).message}`);
        return 1;
      }
    }
    const note = result.recorded ? "recorded as a no-issue day" : "not recorded, since today may still get an issue";
    log(`\nNo editions published — nothing written (${note}).`);
    return 1;
  }

  if (result.failed.length > 0) {
    log(`\n⚠ ${result.failed.length} edition(s) failed to fetch: ` +
      result.failed.map((f) => `${f.name} (${f.reason})`).join(", "));
  }
  log(`\nWrote manifest.json (${result.written.length} editions)`);
  log(`Updated manifest-${date.slice(0, 4)}.json`);

  try {
    const outcome = doPublish(`chore: update TLDR archive for ${date}`);
    if (outcome === "unchanged") log("\n✓ Archive already up to date — nothing to commit");
    if (outcome === "pushed") log("\n✓ Pushed to git");
    if (outcome === "skipped") log("\n✓ Written (INGEST_PUBLISH=none, no git)");
  } catch (e) {
    log(`\n✗ Git push failed: ${(e as Error).message}`);
    return 1;
  }
  return 0;
}
