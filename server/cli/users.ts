/** `npm run users -- list | invite <email> | disable <email> | enable <email>` (see usersCommand.ts). */
import { openDatabaseFromEnv } from "../start";
import { runUsersCommand } from "../usersCommand";

async function main() {
  const db = await openDatabaseFromEnv();
  try {
    process.exitCode = await runUsersCommand(db, process.argv.slice(2), (s) => console.log(s));
  } finally {
    await db.close();
  }
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
