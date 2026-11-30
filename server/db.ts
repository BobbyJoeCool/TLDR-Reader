/**
 * db.ts
 *
 * The one database interface the server uses. Production talks to Postgres
 * through `pg`; dev mode and the tests use PGlite (Postgres compiled to WASM)
 * so they need no database server. Both speak the same SQL and `$1` params.
 */

export interface Db {
  /** One statement with `$1`-style parameters. */
  query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /** Several statements, no parameters (migrations). */
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

/** Postgres via a `pg` connection pool. */
export async function createPgDb(url: string): Promise<Db> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 5 });
  return {
    query: async (sql, params) => {
      const r = await pool.query(sql, params as any[]);
      return { rows: r.rows };
    },
    exec: async (sql) => { await pool.query(sql); },
    close: () => pool.end(),
  };
}

/**
 * PGlite: in memory, or persisted to `dataDir`. Only for dev and tests; the
 * package is a dev dependency and isn't in the production image.
 */
export async function createPgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(dataDir);
  return {
    query: async (sql, params) => {
      const r = await pg.query(sql, params as any[]);
      return { rows: r.rows as any[] };
    },
    exec: async (sql) => { await pg.exec(sql); },
    close: () => pg.close(),
  };
}
