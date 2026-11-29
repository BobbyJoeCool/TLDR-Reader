import type { AddressInfo } from "net";
import type { Server } from "http";
import { createPgliteDb, type Db } from "../../../server/db";
import { runMigrations } from "../../../server/migrate";

/** Fresh in-memory Postgres (PGlite) with the schema applied. */
export async function freshDb(): Promise<Db> {
  const db = await createPgliteDb();
  await runMigrations(db);
  return db;
}

/** Starts an Express app on a random port; returns its base URL and a stop function. */
export async function listen(app: { listen: (port: number, cb: () => void) => Server }) {
  const server: Server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
