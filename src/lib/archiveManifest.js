/**
 * archiveManifest.js
 *
 * Pure helpers for reading the archive's per-year manifests
 * (`/data/archive/manifest-YYYY.json`).
 *
 * The ingest pipeline files each day under the year in its own date, so a week
 * that crosses New Year is split across two files: Mon–Thu Dec 28–31 in
 * manifest-2026, Fri Jan 1 in manifest-2027, both with weekStart 2026-12-28.
 * The app therefore loads every year from the first archived year to the
 * current one and merges them into one newest-first list of weeks.
 */

/** The archive starts in 2026; there are no earlier manifest files. */
export const FIRST_ARCHIVE_YEAR = 2026;

/**
 * Years whose manifests should be loaded, newest first.
 *
 * @param {Date} today - The viewer's current date.
 * @returns {number[]} e.g. [2027, 2026] on any day in 2027.
 */
export function manifestYears(today = new Date()) {
  const years = [];
  for (let y = today.getFullYear(); y >= FIRST_ARCHIVE_YEAR; y--) years.push(y);
  return years;
}

/**
 * Merges year manifests into one `{ weeks }` object.
 *
 * - Weeks with the same `weekStart` (a week split across two years) have
 *   their `days` combined.
 * - The result is sorted newest week first, so `weeks[0]` is the most recent
 *   week with data ("This Week") and `weeks[1]` the one before ("Last Week").
 * - `null`/missing manifests (a year with no file yet) are skipped.
 *
 * @param {Array<{ weeks?: Array<{ weekStart: string, days: Record<string, string|null> }> } | null>} manifests
 * @returns {{ weeks: Array<{ weekStart: string, days: Record<string, string|null> }> } | null}
 *   `null` when no manifest was available at all.
 */
export function mergeManifests(manifests) {
  const present = manifests.filter(Boolean);
  if (present.length === 0) return null;

  const byStart = new Map();
  for (const m of present) {
    for (const week of m.weeks ?? []) {
      const existing = byStart.get(week.weekStart);
      byStart.set(week.weekStart, {
        weekStart: week.weekStart,
        days: { ...(existing?.days ?? {}), ...week.days },
      });
    }
  }

  // weekStart is YYYY-MM-DD, so string order is date order.
  const weeks = [...byStart.values()].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  return { weeks };
}

/**
 * Folder for one day's files. The year comes from the date itself.
 *
 * @param {string} date - YYYY-MM-DD
 * @returns {string} e.g. `/data/archive/2027/2027-01-04`
 */
export function dayPath(date) {
  return `/data/archive/${date.slice(0, 4)}/${date}`;
}
