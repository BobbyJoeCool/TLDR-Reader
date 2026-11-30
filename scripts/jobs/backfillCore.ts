/**
 * backfillCore.ts
 *
 * Finds weekdays missing from the archive and fills them. The CLI wrapper is
 * backfill.ts; everything testable lives here.
 *
 * A weekday is "missing" when it's in the requested range, isn't listed in any
 * year manifest, and isn't on the no-issue list (days TLDR didn't publish).
 * Dates given explicitly on the command line are always fetched, even if the
 * archive already has them, so a day can be refreshed on purpose.
 *
 * Exit codes:
 *   0  no gaps, or every gap was filled or recorded as no-issue
 *   1  the git publish failed, or would have: not on main (INGEST_PUBLISH=git only;
 *      checked before anything is fetched)
 *   2  at least one date failed to fetch and is still missing
 *   64 bad command-line arguments
 */

import { ARCHIVE_START, todayInChicago } from "../config/archive";
import { readArchivedDates } from "../archive/archivedDates";
import { readNoIssueDates } from "../archive/noIssueList";
import { ingestDate, type IngestDeps, type IngestResult } from "./ingestDate";
import { publish as realPublish, assertCanPublish, type PublishOutcome } from "./publish";

export interface BackfillOptions {
  /** Explicit dates; when given, range options are not allowed. */
  dates: string[];
  from?: string;
  to?: string;
  /** Look back this many calendar days, ending today. */
  days?: number;
  dryRun: boolean;
  /** Ignore the no-issue list for this run. */
  recheck: boolean;
}

/** A problem with the arguments. The CLI prints it with the usage text. */
export class UsageError extends Error {}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const USAGE = `Usage: npm run backfill -- [options] [YYYY-MM-DD ...]

Finds weekdays missing from the archive and fetches them.

Options:
  --dry-run          list the missing days, fetch nothing
  --from YYYY-MM-DD  start of the range (default: ${ARCHIVE_START}, the archive's start)
  --to YYYY-MM-DD    end of the range (default: today, Central time)
  --days N           only the last N days, ending today (can't be used with --from/--to)
  --recheck          also retry days recorded as "no issue"
  -h, --help         show this help

Dates given directly are fetched even if already archived.`;

/** Parses CLI arguments. Throws UsageError on anything unexpected. */
export function parseArgs(argv: string[]): BackfillOptions | "help" {
  const opts: BackfillOptions = { dates: [], dryRun: false, recheck: false };
  const takeValue = (i: number, flag: string): string => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new UsageError(`${flag} needs a value`);
    return v;
  };

  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    let inline: string | undefined;
    if (arg.startsWith("--") && arg.includes("=")) {
      [arg, inline] = [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)];
    }
    const value = (flag: string) => {
      if (inline !== undefined) return inline;
      const v = takeValue(i, flag);
      i++;
      return v;
    };

    switch (arg) {
      case "-h":
      case "--help": return "help";
      case "--dry-run": opts.dryRun = true; break;
      case "--recheck": opts.recheck = true; break;
      case "--from": opts.from = value("--from"); break;
      case "--to": opts.to = value("--to"); break;
      case "--days": {
        const raw = value("--days");
        if (!/^\d+$/.test(raw) || Number(raw) < 1) throw new UsageError(`--days must be a whole number of 1 or more, got "${raw}"`);
        opts.days = Number(raw);
        break;
      }
      default:
        if (arg.startsWith("-")) throw new UsageError(`Unknown option ${arg}`);
        opts.dates.push(arg);
    }
  }
  return opts;
}

/** True if `s` is a real calendar date in YYYY-MM-DD form. */
export function isValidDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`); // noon UTC: immune to DST and local time zone
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Every Monday–Friday from `from` to `to`, inclusive, ascending. */
export function weekdaysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(d);
  }
  return out;
}

export interface Plan {
  /** Dates to fetch, ascending. */
  dates: string[];
  /** The scanned range, or null when explicit dates were given. */
  range: { from: string; to: string } | null;
}

/**
 * Decides which dates to fetch. Pure: all inputs are passed in.
 * Throws UsageError for dates before the archive start, in the future,
 * malformed, or conflicting options.
 */
export function planBackfill(
  opts: BackfillOptions,
  ctx: { today: string; archived: Set<string>; noIssue: Set<string> }
): Plan {
  const check = (d: string, what: string) => {
    if (!isValidDate(d)) throw new UsageError(`${what} "${d}" isn't a valid YYYY-MM-DD date`);
    if (d < ARCHIVE_START) throw new UsageError(`${what} ${d} is before the archive starts (${ARCHIVE_START})`);
    if (d > ctx.today) throw new UsageError(`${what} ${d} is in the future (today is ${ctx.today})`);
  };

  if (opts.dates.length > 0) {
    if (opts.from || opts.to || opts.days) throw new UsageError("Give either dates or --from/--to/--days, not both");
    opts.dates.forEach((d) => check(d, "Date"));
    return { dates: [...new Set(opts.dates)].sort(), range: null };
  }

  if (opts.days && (opts.from || opts.to)) throw new UsageError("--days can't be combined with --from or --to");

  let from = opts.from ?? ARCHIVE_START;
  const to = opts.to ?? ctx.today;
  if (opts.days) {
    // Clamp to the archive start: a long window early on just scans everything.
    from = addDays(ctx.today, -(opts.days - 1));
    if (from < ARCHIVE_START) from = ARCHIVE_START;
  }
  check(from, "--from");
  check(to, "--to");
  if (from > to) throw new UsageError(`--from ${from} is after --to ${to}`);

  const dates = weekdaysBetween(from, to).filter(
    (d) => !ctx.archived.has(d) && (opts.recheck || !ctx.noIssue.has(d))
  );
  return { dates, range: { from, to } };
}

/** Commit message for a backfill that wrote `dates` (ascending). */
export function commitMessage(dates: string[]): string {
  if (dates.length === 1) return `chore: update TLDR archive for ${dates[0]}`;
  if (dates.length <= 5) return `chore: backfill TLDR archive for ${dates.join(", ")}`;
  return `chore: backfill TLDR archive for ${dates.length} days (${dates[0]} to ${dates[dates.length - 1]})`;
}

export interface BackfillDeps extends IngestDeps {
  today?: string;
  archived?: Set<string>;
  noIssue?: Set<string>;
  ingest?: (date: string, deps: IngestDeps) => Promise<IngestResult>;
  publish?: (message: string) => PublishOutcome;
  /** Throws if publishing can't work here (wrong branch). Runs before any fetch. */
  checkPublish?: () => void;
  /** Pause between dates. */
  pauseBetweenDates?: number;
}

export interface BackfillReport {
  plan: Plan;
  results: IngestResult[];
  publish: PublishOutcome | "failed" | null;
  exitCode: 0 | 1 | 2;
}

/**
 * Runs a backfill: plan, fetch each missing date one at a time, publish once.
 * Throws UsageError for bad options (nothing is fetched).
 */
export async function runBackfill(opts: BackfillOptions, deps: BackfillDeps = {}): Promise<BackfillReport> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const ingest = deps.ingest ?? ingestDate;
  const doPublish = deps.publish ?? ((m: string) => realPublish(m));

  const today = deps.today ?? todayInChicago();
  const plan = planBackfill(opts, {
    today,
    archived: deps.archived ?? readArchivedDates(),
    noIssue: deps.noIssue ?? readNoIssueDates(),
  });

  const scope = plan.range ? `${plan.range.from} to ${plan.range.to}` : "the dates given";
  if (plan.dates.length === 0) {
    log(`No missing weekdays in ${scope}.`);
    return { plan, results: [], publish: null, exitCode: 0 };
  }

  log(`${plan.dates.length} missing weekday(s) in ${scope}:`);
  log(`  ${plan.dates.join(", ")}`);
  if (opts.dryRun) {
    log("\nDry run: nothing fetched.");
    return { plan, results: [], publish: null, exitCode: 0 };
  }

  try {
    (deps.checkPublish ?? (() => assertCanPublish()))();
  } catch (e) {
    log(`\n✗ ${(e as Error).message}\nNothing fetched.`);
    return { plan, results: [], publish: "failed", exitCode: 1 };
  }

  const results: IngestResult[] = [];
  for (const [i, date] of plan.dates.entries()) {
    if (i > 0) await sleep(deps.pauseBetweenDates ?? 3000);
    log(`\n${date}`);
    results.push(await ingest(date, { fetchIssue: deps.fetchIssue, sleep: deps.sleep, log, today }));
  }

  log("\nSummary");
  for (const r of results) {
    if (r.status === "written") {
      const warn = r.failed.length ? `, ${r.failed.length} failed` : "";
      log(`  ✓ ${r.date}  ${r.written.length} editions${warn}`);
    }
    if (r.status === "no-issue" && r.recorded) log(`  — ${r.date}  no issue (recorded)`);
    if (r.status === "no-issue" && !r.recorded) log(`  — ${r.date}  not published yet (today, not recorded; the next run checks again)`);
    if (r.status === "failed") log(`  ✗ ${r.date}  fetch failed (${r.failed[0].reason})`);
  }

  const written = results.filter((r) => r.status === "written").map((r) => r.date);
  const anyFailed = results.some((r) => r.status === "failed");

  // Publish whenever something changed on disk: written days or new no-issue entries.
  let publishOutcome: BackfillReport["publish"] = null;
  const recorded = results.filter((r) => r.status === "no-issue" && r.recorded).map((r) => r.date);
  if (written.length || recorded.length) {
    const message = written.length ? commitMessage(written) : `chore: record TLDR no-issue days ${recorded.join(", ")}`;
    try {
      publishOutcome = doPublish(message);
      if (publishOutcome === "pushed") log("\n✓ Pushed to git (one commit)");
      if (publishOutcome === "unchanged") log("\n✓ Nothing new to commit");
    } catch (e) {
      log(`\n✗ Git publish failed: ${(e as Error).message}`);
      return { plan, results, publish: "failed", exitCode: 1 };
    }
  }

  if (anyFailed) log("\nSome days are still missing; run backfill again later.");
  return { plan, results, publish: publishOutcome, exitCode: anyFailed ? 2 : 0 };
}
