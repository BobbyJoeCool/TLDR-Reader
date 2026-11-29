/**
 * archivedDates.ts
 *
 * Reads which dates the archive already has, from the year manifests
 * (`manifest-YYYY.json`). The manifests, not the day folders, are the source
 * of truth: a day whose folder exists but never made it into the manifest
 * (a run that crashed half way) isn't visible in the app, so it counts as
 * missing and backfill fills it again.
 */

import * as fs from "fs";
import * as path from "path";
import { getArchiveRoot } from "../config/archive";

/** Every date listed in any year manifest. */
export function readArchivedDates(): Set<string> {
  const root = getArchiveRoot();
  const out = new Set<string>();
  if (!fs.existsSync(root)) return out;
  for (const name of fs.readdirSync(root)) {
    if (!/^manifest-\d{4}\.json$/.test(name)) continue;
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
      for (const week of manifest.weeks ?? []) {
        for (const date of Object.values(week.days ?? {})) {
          if (typeof date === "string") out.add(date);
        }
      }
    } catch {
      // An unreadable manifest contributes nothing; its days will show as missing.
    }
  }
  return out;
}
