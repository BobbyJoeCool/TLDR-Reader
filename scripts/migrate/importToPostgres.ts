#!/usr/bin/env npx tsx
/**
 * importToPostgres.ts (one-time)
 *
 *   DATABASE_URL='postgres://postgres:<pw>@localhost:15433/postgres' \
 *     npx tsx scripts/migrate/importToPostgres.ts cosmos-export.json --map '<azureUserId>=<email>'
 *
 * Loads the export from exportCosmos.ts. Each Cosmos user id must be mapped to
 * the email that person will sign in with; unmapped users are listed and
 * skipped. Run the server's migrations first (the server does that on start).
 * Running it twice doesn't duplicate anything.
 */

import * as fs from "fs";
import { createPgDb } from "../../server/db";
import { runMigrations } from "../../server/migrate";
import { importDocs, parseMappings, type CosmosDoc } from "./cosmosData";

async function main() {
  const { file, map } = parseMappings(process.argv.slice(2));
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the Postgres to import into");
  const docs: CosmosDoc[] = JSON.parse(fs.readFileSync(file, "utf8"));

  const db = await createPgDb(process.env.DATABASE_URL);
  try {
    await runMigrations(db); // no-op if the server already ran them
    const report = await importDocs(db, docs, map);
    for (const u of report.users) {
      console.log(`${u.email}: imported ${u.flagged} flagged, ${u.saved} saved` + (u.skipped ? `, skipped ${u.skipped} unusable` : ""));
    }
    if (report.unmapped.length) console.log(`Not imported (no --map): ${report.unmapped.join(", ")}`);
    console.log("Rows that already existed were left alone; imported counts are new rows only.");
  } finally {
    await db.close();
  }
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
