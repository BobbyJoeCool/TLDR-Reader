/**
 * noIssueList.ts
 *
 * Remembers weekdays TLDR didn't publish (holidays), so backfill doesn't
 * re-fetch 14 edition pages for Christmas on every run.
 *
 * File: `{archive}/no-issue-{year}.json`, shape `{ "year": 2026, "dates": ["2026-11-26"] }`,
 * dates sorted ascending. Lives next to the archive so it's backed up with it.
 *
 * Only a date where every edition came back "not published" and none failed
 * belongs here. A date that couldn't be fetched is never recorded, so it's
 * retried next time.
 */

import * as fs from "fs";
import * as path from "path";
import { getArchiveRoot } from "../config/archive";

function fileFor(year: string): string {
  return path.join(getArchiveRoot(), `no-issue-${year}.json`);
}

function readYear(year: string): string[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(fileFor(year), "utf8"));
    return Array.isArray(parsed.dates) ? parsed.dates : [];
  } catch {
    return []; // no file yet, or unreadable: treat as empty
  }
}

function writeYear(year: string, dates: string[]): void {
  fs.mkdirSync(getArchiveRoot(), { recursive: true });
  const body = { year: Number(year), dates: [...new Set(dates)].sort() };
  fs.writeFileSync(fileFor(year), JSON.stringify(body, null, 2) + "\n");
}

/** Every recorded no-issue date across all years. */
export function readNoIssueDates(): Set<string> {
  const root = getArchiveRoot();
  const out = new Set<string>();
  if (!fs.existsSync(root)) return out;
  for (const name of fs.readdirSync(root)) {
    const m = /^no-issue-(\d{4})\.json$/.exec(name);
    if (m) readYear(m[1]).forEach((d) => out.add(d));
  }
  return out;
}

/** Records `date` as a day TLDR didn't publish. Idempotent. */
export function addNoIssueDate(date: string): void {
  const year = date.slice(0, 4);
  const dates = readYear(year);
  if (!dates.includes(date)) writeYear(year, [...dates, date]);
}

/**
 * Removes `date` from the list (used when a re-check finds the day did have
 * an issue after all). Does nothing if it isn't recorded.
 */
export function removeNoIssueDate(date: string): void {
  const year = date.slice(0, 4);
  const dates = readYear(year);
  if (dates.includes(date)) writeYear(year, dates.filter((d) => d !== date));
}
