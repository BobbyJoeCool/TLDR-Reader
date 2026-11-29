/**
 * cosmosData.ts
 *
 * Shared logic for the one-time move from Cosmos DB to Postgres.
 *
 * Cosmos held one document per user in the `userState` container:
 *   { id, userId, flagged: [{ url, title, summary, edition, date, day, flaggedAt, isRead }],
 *     saved:   [{ url, title, summary, edition, date, savedAt }] }
 * `userId` is the Azure Static Web Apps principal id, not an email, so the
 * import needs a mapping from each id to the email the person signs in with now.
 */

import type { Db } from "../../server/db";
import { cleanArticle } from "../../server/api";
import { normalizeEmail } from "../../server/users";

export interface CosmosDoc {
  id?: string;
  userId: string;
  flagged?: any[];
  saved?: any[];
}

/** Minimal slice of the @azure/cosmos container API the export uses. */
export interface CosmosContainer {
  items: { readAll(): { fetchAll(): Promise<{ resources: any[] }> } };
}

/** Reads every user document, dropping Cosmos system fields (_rid, _etag, …). */
export async function exportUserState(container: CosmosContainer): Promise<CosmosDoc[]> {
  const { resources } = await container.items.readAll().fetchAll();
  return resources
    .filter((d) => d && typeof d.userId === "string")
    .map(({ id, userId, flagged, saved }) => ({ id, userId, flagged: flagged ?? [], saved: saved ?? [] }));
}

/** One line per user: id, flag count, save count. */
export function summarize(docs: CosmosDoc[]): string {
  if (docs.length === 0) return "No user documents found.";
  return docs
    .map((d) => `${d.userId}  flagged=${d.flagged?.length ?? 0}  saved=${d.saved?.length ?? 0}`)
    .join("\n");
}

/** Parses repeated `--map <azureUserId>=<email>` arguments. */
export function parseMappings(argv: string[]): { file: string; map: Map<string, string> } {
  let file: string | undefined;
  const map = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--map" || a.startsWith("--map=")) {
      const v = a === "--map" ? argv[++i] : a.slice("--map=".length);
      const eq = v?.indexOf("=") ?? -1;
      if (!v || eq <= 0 || eq === v.length - 1) throw new Error(`--map needs <azureUserId>=<email>, got "${v ?? ""}"`);
      map.set(v.slice(0, eq), normalizeEmail(v.slice(eq + 1)));
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown option ${a}`);
    } else if (!file) {
      file = a;
    } else {
      throw new Error(`Unexpected argument ${a}`);
    }
  }
  if (!file) throw new Error("Give the export file: importToPostgres.ts cosmos-export.json --map <id>=<email>");
  if (map.size === 0) throw new Error("Give at least one --map <azureUserId>=<email>");
  return { file, map };
}

const isoOrNull = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

export interface ImportReport {
  users: { email: string; flagged: number; saved: number; skipped: number }[];
  unmapped: string[];
}

/**
 * Loads mapped users' flags and saves. Safe to run twice: rows that already
 * exist are left alone. A mapped email with no user row is created as
 * `invited` (it turns active on first sign-in). Original flaggedAt/savedAt
 * times are kept. Items without a usable url/title are skipped and counted.
 */
export async function importDocs(db: Db, docs: CosmosDoc[], map: Map<string, string>): Promise<ImportReport> {
  const report: ImportReport = { users: [], unmapped: [] };

  for (const doc of docs) {
    const email = map.get(doc.userId);
    if (!email) { report.unmapped.push(doc.userId); continue; }

    await db.query(`INSERT INTO users (email, status) VALUES ($1, 'invited') ON CONFLICT (email) DO NOTHING`, [email]);
    const userId: number = (await db.query(`SELECT id FROM users WHERE email = $1`, [email])).rows[0].id;
    const entry = { email, flagged: 0, saved: 0, skipped: 0 };

    for (const item of doc.flagged ?? []) {
      const a = cleanArticle(item);
      if (!a) { entry.skipped++; continue; }
      const r = await db.query(
        `INSERT INTO flagged (user_id, url, title, summary, edition, date, day, is_read, flagged_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::timestamptz, now()))
         ON CONFLICT (user_id, url) DO NOTHING RETURNING url`,
        [userId, a.url, a.title, a.summary, a.edition, a.date, a.day, !!item.isRead, isoOrNull(item.flaggedAt)]
      );
      entry.flagged += r.rows.length;
    }

    for (const item of doc.saved ?? []) {
      const a = cleanArticle(item);
      if (!a) { entry.skipped++; continue; }
      const r = await db.query(
        `INSERT INTO saved (user_id, url, title, summary, edition, date, saved_at)
         VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, now()))
         ON CONFLICT (user_id, url) DO NOTHING RETURNING url`,
        [userId, a.url, a.title, a.summary, a.edition, a.date, isoOrNull(item.savedAt)]
      );
      entry.saved += r.rows.length;
    }

    report.users.push(entry);
  }
  return report;
}
