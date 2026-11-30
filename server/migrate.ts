/**
 * migrate.ts
 *
 * Applies server/migrations/*.sql in filename order, each once, recording
 * them in `schema_migrations`. Safe to run on every start.
 */

import * as fs from "fs";
import * as path from "path";
import type { Db } from "./db";
import { ensureAdmin } from "./users";

const MIGRATIONS_DIR = path.join(__dirname, "migrations");

/** Applies pending migrations. Returns the names applied this time. */
export async function runMigrations(db: Db, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const done = new Set((await db.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));

  const applied: string[] = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    // Sent as one multi-statement string with no BEGIN/COMMIT of its own:
    // Postgres runs that as a single implicit transaction, so a failing
    // migration leaves nothing half-applied (and no connection stuck in an
    // aborted transaction).
    const name = file.replace(/'/g, "''");
    await db.exec(`${sql}\n;INSERT INTO schema_migrations (name) VALUES ('${name}');`);
    applied.push(file);
  }
  return applied;
}

/** Migrations plus the admin account from ADMIN_EMAIL (if set). */
export async function prepareDatabase(db: Db, adminEmail?: string): Promise<string[]> {
  const applied = await runMigrations(db);
  if (adminEmail) await ensureAdmin(db, adminEmail);
  return applied;
}
