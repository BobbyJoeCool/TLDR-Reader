/**
 * app.ts
 *
 * Builds the Express app: one process serves the React build, the article
 * archive and the API.
 *
 *   /healthz          liveness check for Docker (no auth, reveals nothing)
 *   everything else   requires a valid Access token (or dev mode)
 *   /api/*            also requires an active user (api.ts)
 *   /data/archive/*   files from ARCHIVE_DIR (read-only mount on the server)
 *   /*                files from dist/, falling back to index.html
 */

import express, { type Request, type Response, type NextFunction } from "express";
import * as path from "path";
import type { Db } from "./db";
import { requireAuth, type Authenticator } from "./auth";
import { apiRouter } from "./api";

export interface AppOptions {
  db: Db;
  authenticate: Authenticator;
  devMode: boolean;
  distDir: string;
  archiveDir: string;
  log?: (msg: string) => void;
}

export function createApp(opts: AppOptions) {
  const log = opts.log ?? ((m: string) => console.log(m));
  const app = express();
  app.disable("x-powered-by");

  app.get("/healthz", (_req, res) => { res.json({ ok: true }); });

  app.use(requireAuth(opts.authenticate, log));

  app.use("/api", apiRouter(opts.db, { devMode: opts.devMode }));

  // Archive JSON changes daily; let browsers revalidate rather than cache blindly.
  app.use("/data/archive", express.static(opts.archiveDir, {
    index: false, fallthrough: false, dotfiles: "deny", maxAge: 0,
  }));

  app.use(express.static(opts.distDir, { index: false, dotfiles: "deny" }));

  // Single-page app: any other GET gets index.html.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    res.sendFile(path.join(opts.distDir, "index.html"), (err) => { if (err) next(err); });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = typeof err?.status === "number" ? err.status : typeof err?.statusCode === "number" ? err.statusCode : 500;
    if (status >= 500) log(`500 ${req.method} ${req.path}: ${err?.stack ?? err}`);
    if (req.path.startsWith("/api/")) {
      res.status(status).json({ error: status === 500 ? "server-error" : "error" });
    } else {
      res.status(status).type("text/plain").send(status === 404 ? "Not found" : "Something went wrong");
    }
  });

  return app;
}
