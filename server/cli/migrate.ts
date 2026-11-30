/**
 * `npm run migrate`: applies pending SQL migrations and makes ADMIN_EMAIL an
 * active admin. The server also does this on every start; this command is for
 * running it on demand.
 */
import { openDatabaseFromEnv } from "../start";
import { prepareDatabase } from "../migrate";

async function main() {
  const db = await openDatabaseFromEnv();
  try {
    const admin = process.env.ADMIN_EMAIL?.trim().toLowerCase() || undefined;
    const applied = await prepareDatabase(db, admin);
    console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database already up to date.");
    if (admin) console.log(`Admin: ${admin}`);
  } finally {
    await db.close();
  }
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
