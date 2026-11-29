/**
 * ingestDate.ts
 *
 * Archives every TLDR edition for one date: fetch → parse → write, then the
 * day and year manifests. Shared by the daily job (ingestToday.ts) and
 * backfill (backfill.ts). It never exits the process or touches git; callers
 * decide what the result means.
 */

import { EDITIONS } from "../config/newsletters";
import { fetchIssue as realFetchIssue, type FetchResult } from "../scraper/fetchIssue";
import { parseIssue } from "../scraper/parseIssue";
import { writeEdition } from "../archive/writeEdition";
import { writeDailyManifest } from "../archive/writeDailyManifest";
import { writeYearManifest } from "../archive/writeYearManifest";
import { addNoIssueDate, removeNoIssueDate } from "../archive/noIssueList";
import { todayInChicago } from "../config/archive";

export type IngestStatus =
  /** At least one edition was written; the day is now in the archive. */
  | "written"
  /** Every edition answered "not published" and nothing failed: a holiday. */
  | "no-issue"
  /** Nothing written and at least one fetch failed: try again later. */
  | "failed";

export interface IngestResult {
  date: string;
  status: IngestStatus;
  /**
   * "no-issue" only: true when the date was added to the no-issue list. False
   * for today (or later), since the newsletters may just not be out yet.
   */
  recorded: boolean;
  written: { name: string; file: string; articles: number }[];
  failed: { name: string; reason: string }[];
}

export interface IngestDeps {
  fetchIssue?: (slug: string, date: string) => Promise<FetchResult>;
  /** Pause between editions. Tests pass a no-op. */
  sleep?: (ms: number) => Promise<void>;
  /** Progress output (one line per edition). Defaults to stdout. */
  log?: (line: string) => void;
  /** Today's date (YYYY-MM-DD). Defaults to today in Central time. */
  today?: string;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Archives one date.
 *
 * Editions run one at a time with a 1-second pause after each written edition:
 * rapid sequential requests occasionally get TLDR's redirect-to-root response,
 * which would look like "not published".
 *
 * Side effects:
 *   - "written": edition files, the day manifest and the year manifest; the
 *     date is removed from the no-issue list if it was there.
 *   - "no-issue": the date is added to the no-issue list, but only once the
 *     day is over (before today, Central time). Today can't be recorded: TLDR
 *     may simply not have published yet, and a recorded date is skipped by
 *     later backfills.
 *   - "failed": nothing is written.
 */
export async function ingestDate(date: string, deps: IngestDeps = {}): Promise<IngestResult> {
  const fetchIssue = deps.fetchIssue ?? realFetchIssue;
  const sleep = deps.sleep ?? defaultSleep;
  const log = deps.log ?? ((line: string) => console.log(line));

  const written: IngestResult["written"] = [];
  const failed: IngestResult["failed"] = [];

  for (const edition of EDITIONS) {
    // padEnd keeps the status column aligned across all editions.
    const label = `  ${edition.name.padEnd(20)}`;

    const result = await fetchIssue(edition.slug, date);
    if (result.kind === "not-published") { log(`${label}— not published`); continue; }
    if (result.kind === "error") {
      log(`${label}✗  fetch failed (${result.reason})`);
      failed.push({ name: edition.name, reason: result.reason });
      continue;
    }

    const articles = parseIssue(result.html);
    if (!articles) { log(`${label}— no articles`); continue; }

    writeEdition(articles, edition, date);
    written.push({ name: edition.name, file: edition.file, articles: articles.length });
    log(`${label}✓  ${articles.length} articles`);

    await sleep(1000);
  }

  if (written.length > 0) {
    writeDailyManifest(date, written.map(({ name, file }) => ({ name, file })));
    writeYearManifest(date);
    removeNoIssueDate(date);
    return { date, status: "written", recorded: false, written, failed };
  }

  if (failed.length > 0) return { date, status: "failed", recorded: false, written, failed };

  const dayIsOver = date < (deps.today ?? todayInChicago());
  if (dayIsOver) addNoIssueDate(date);
  return { date, status: "no-issue", recorded: dayIsOver, written, failed };
}
