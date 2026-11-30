/**
 * api.ts
 *
 * The /api routes. Same paths, actions and response shapes as the old Azure
 * Functions, so the React hooks didn't have to change:
 *
 *   GET  /api/me             → { email, displayName, role }
 *   GET  /api/userstate      → { flagged: [...] }
 *   POST /api/userstate      { action: "flag", article } | { action: "unflag", url } | { action: "read", url, isRead }
 *   GET  /api/savedarticles  → { saved: [...] }
 *   POST /api/savedarticles  { action: "save", article } | { action: "unsave", url }
 *
 * Every POST answers with the whole updated list. Each flag/save is its own
 * row, so two tabs writing at once can't overwrite each other (the old
 * one-document-per-user design could).
 */

import express, { type Request, type Response, type NextFunction } from "express";
import type { Db } from "./db";
import { checkUser, ensureDevUser, touchUser, type User } from "./users";

export interface Article {
  url: string;
  title: string;
  summary: string | null;
  edition: string | null;
  date: string | null;
  day: string | null;
}

const optionalText = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.length > 0 ? v.slice(0, max) : null;

/**
 * Validates an article from a request body. Returns null if it can't be
 * stored: url must be an http(s) URL and title must be non-empty. Optional
 * fields that are missing or malformed become null rather than failing.
 */
export function cleanArticle(a: unknown): Article | null {
  if (!a || typeof a !== "object") return null;
  const o = a as Record<string, unknown>;
  if (typeof o.url !== "string" || !/^https?:\/\//.test(o.url) || o.url.length > 2048) return null;
  if (typeof o.title !== "string" || !o.title.trim()) return null;
  const date = typeof o.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null;
  return {
    url: o.url,
    title: o.title.slice(0, 1000),
    summary: optionalText(o.summary, 5000),
    edition: optionalText(o.edition, 100),
    date,
    day: optionalText(o.day, 20),
  };
}

async function listFlagged(db: Db, userId: number) {
  return (await db.query(
    `SELECT url, title, summary, edition, date::text AS date, day,
            is_read AS "isRead", flagged_at AS "flaggedAt"
       FROM flagged WHERE user_id = $1 ORDER BY flagged_at, url`, [userId]
  )).rows;
}

async function listSaved(db: Db, userId: number) {
  return (await db.query(
    `SELECT url, title, summary, edition, date::text AS date, saved_at AS "savedAt"
       FROM saved WHERE user_id = $1 ORDER BY saved_at, url`, [userId]
  )).rows;
}

const badRequest = (res: Response, message: string) => res.status(400).json({ error: "bad-request", message });

/** Wraps an async handler so a rejected promise reaches the error handler. */
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

export function apiRouter(db: Db, opts: { devMode: boolean }) {
  const router = express.Router();
  router.use(express.json({ limit: "100kb" }));

  // Second gate: the signed-in email must belong to an active user.
  router.use(async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const email: string = res.locals.email;
      if (opts.devMode) await ensureDevUser(db, email);
      const gate = await checkUser(db, email);
      if (!gate.ok) {
        res.status(403).json({
          error: gate.reason,
          message: gate.reason === "disabled"
            ? "Your TLDR Reader account has been turned off."
            : "Your account isn't active. Ask Bob for an invite.",
        });
        return;
      }
      res.locals.user = gate.user;
      next();
    } catch (e) {
      next(e);
    }
  });

  router.get("/me", wrap(async (_req, res) => {
    const user: User = res.locals.user;
    await touchUser(db, user.id);
    res.json({ email: user.email, displayName: user.displayName, role: user.role });
  }));

  router.get("/userstate", wrap(async (_req, res) => {
    res.json({ flagged: await listFlagged(db, res.locals.user.id) });
  }));

  router.post("/userstate", wrap(async (req, res) => {
    const userId: number = res.locals.user.id;
    const { action, article, url, isRead } = req.body ?? {};

    if (action === "flag") {
      const a = cleanArticle(article);
      if (!a) return badRequest(res, "flag needs an article with an http(s) url and a title");
      await db.query(
        `INSERT INTO flagged (user_id, url, title, summary, edition, date, day)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (user_id, url) DO NOTHING`,
        [userId, a.url, a.title, a.summary, a.edition, a.date, a.day]
      );
    } else if (action === "unflag") {
      if (typeof url !== "string") return badRequest(res, "unflag needs a url");
      await db.query("DELETE FROM flagged WHERE user_id = $1 AND url = $2", [userId, url]);
    } else if (action === "read") {
      if (typeof url !== "string") return badRequest(res, "read needs a url");
      await db.query("UPDATE flagged SET is_read = $3 WHERE user_id = $1 AND url = $2", [userId, url, !!isRead]);
    } else {
      return badRequest(res, "Unknown action");
    }
    res.json({ flagged: await listFlagged(db, userId) });
  }));

  router.get("/savedarticles", wrap(async (_req, res) => {
    res.json({ saved: await listSaved(db, res.locals.user.id) });
  }));

  router.post("/savedarticles", wrap(async (req, res) => {
    const userId: number = res.locals.user.id;
    const { action, article, url } = req.body ?? {};

    if (action === "save") {
      const a = cleanArticle(article);
      if (!a) return badRequest(res, "save needs an article with an http(s) url and a title");
      await db.query(
        `INSERT INTO saved (user_id, url, title, summary, edition, date)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (user_id, url) DO NOTHING`,
        [userId, a.url, a.title, a.summary, a.edition, a.date]
      );
    } else if (action === "unsave") {
      if (typeof url !== "string") return badRequest(res, "unsave needs a url");
      await db.query("DELETE FROM saved WHERE user_id = $1 AND url = $2", [userId, url]);
    } else {
      return badRequest(res, "Unknown action");
    }
    res.json({ saved: await listSaved(db, userId) });
  }));

  router.use((_req, res) => { res.status(404).json({ error: "not-found" }); });
  return router;
}
