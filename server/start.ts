/**
 * start.ts
 *
 * Wires config, database and app together. Kept apart from index.ts so the
 * E2E server and tests can start it the same way.
 */

import { loadConfig, type Config } from "./config";
import { createPgDb, createPgliteDb, type Db } from "./db";
import { prepareDatabase } from "./migrate";
import { accessAuthenticator, devAuthenticator } from "./auth";
import { createApp } from "./app";

export async function openDatabase(config: Pick<Config, "databaseUrl" | "pgliteDir">): Promise<Db> {
  if (config.databaseUrl) return createPgDb(config.databaseUrl);
  return createPgliteDb(config.pgliteDir);
}

/**
 * Database for the command-line tools (migrate, users), which don't need the
 * auth settings. DATABASE_URL, or PGLITE_DIR outside production.
 */
export async function openDatabaseFromEnv(env: NodeJS.ProcessEnv = process.env): Promise<Db> {
  if (env.DATABASE_URL) return createPgDb(env.DATABASE_URL);
  if (env.PGLITE_DIR && env.NODE_ENV !== "production") return createPgliteDb(env.PGLITE_DIR);
  throw new Error("DATABASE_URL is required (or PGLITE_DIR for a local dev database)");
}

export async function start(env: NodeJS.ProcessEnv = process.env) {
  const config = loadConfig(env);
  const db = await openDatabase(config);
  const applied = await prepareDatabase(db, config.adminEmail);
  if (applied.length) console.log(`Applied migrations: ${applied.join(", ")}`);

  const devMode = config.authMode === "dev";
  const authenticate = devMode
    ? devAuthenticator(config.devUserEmail)
    : accessAuthenticator({ teamDomain: config.teamDomain!, audience: config.audience! });

  const app = createApp({ db, authenticate, devMode, distDir: config.distDir, archiveDir: config.archiveDir });
  const server = app.listen(config.port, () => {
    console.log(`TLDR Reader on :${config.port} (auth: ${config.authMode}, db: ${config.databaseUrl ? "postgres" : "pglite"})`);
    if (devMode) console.log(`DEV AUTH: every request is signed in as ${config.devUserEmail}`);
  });

  const shutdown = () => { server.close(() => { db.close().finally(() => process.exit(0)); }); };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  return { server, db, config };
}
