/**
 * users.ts
 *
 * The app's own allow-list. Cloudflare Access is the first gate (who can
 * reach the hostname); this is the second (who can use the app). An email
 * that passes Access but has no active row here gets a 403.
 *
 * Status lifecycle: invited → active (automatically, on first sign-in) →
 * disabled (by an admin) → active again if re-enabled.
 */

import type { Db } from "./db";

export type Role = "admin" | "member";
export type Status = "invited" | "active" | "disabled";

export interface User {
  id: number;
  email: string;
  displayName: string | null;
  role: Role;
  status: Status;
  createdAt: Date;
  lastSeenAt: Date | null;
}

const COLUMNS = `id, email, display_name AS "displayName", role, status,
  created_at AS "createdAt", last_seen_at AS "lastSeenAt"`;

/** Emails are compared lowercase and trimmed everywhere. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class UserError extends Error {}

export async function findUser(db: Db, email: string): Promise<User | null> {
  const r = await db.query<User>(`SELECT ${COLUMNS} FROM users WHERE email = $1`, [normalizeEmail(email)]);
  return r.rows[0] ?? null;
}

export async function listUsers(db: Db): Promise<User[]> {
  return (await db.query<User>(`SELECT ${COLUMNS} FROM users ORDER BY created_at, id`)).rows;
}

export type GateResult =
  | { ok: true; user: User }
  | { ok: false; reason: "not-invited" | "disabled" };

/**
 * Decides whether a signed-in email may use the app. An invited user is
 * switched to active here, the first time they get through.
 */
export async function checkUser(db: Db, email: string): Promise<GateResult> {
  const user = await findUser(db, email);
  if (!user) return { ok: false, reason: "not-invited" };
  if (user.status === "disabled") return { ok: false, reason: "disabled" };
  if (user.status === "invited") {
    const r = await db.query<User>(
      `UPDATE users SET status = 'active' WHERE id = $1 RETURNING ${COLUMNS}`, [user.id]
    );
    return { ok: true, user: r.rows[0] };
  }
  return { ok: true, user };
}

/** Records that the user just loaded the app. */
export async function touchUser(db: Db, id: number): Promise<void> {
  await db.query("UPDATE users SET last_seen_at = now() WHERE id = $1", [id]);
}

/**
 * Adds an invited user. Re-inviting a disabled user turns them back to
 * invited; inviting someone already invited or active changes nothing.
 */
export async function inviteUser(db: Db, email: string, invitedBy?: number): Promise<User> {
  const e = normalizeEmail(email);
  if (!EMAIL_RE.test(e)) throw new UserError(`"${email}" doesn't look like an email address`);
  const r = await db.query<User>(
    `INSERT INTO users (email, status, invited_by) VALUES ($1, 'invited', $2)
     ON CONFLICT (email) DO UPDATE SET status = CASE WHEN users.status = 'disabled' THEN 'invited' ELSE users.status END
     RETURNING ${COLUMNS}`,
    [e, invitedBy ?? null]
  );
  return r.rows[0];
}

async function setStatus(db: Db, email: string, status: Status): Promise<User> {
  const r = await db.query<User>(
    `UPDATE users SET status = $2 WHERE email = $1 RETURNING ${COLUMNS}`, [normalizeEmail(email), status]
  );
  if (!r.rows[0]) throw new UserError(`No user with email ${normalizeEmail(email)}`);
  return r.rows[0];
}

export const disableUser = (db: Db, email: string) => setStatus(db, email, "disabled");
export const enableUser = (db: Db, email: string) => setStatus(db, email, "active");

/** Makes `email` an active admin, creating the row if needed. Idempotent. */
export async function ensureAdmin(db: Db, email: string): Promise<User> {
  const e = normalizeEmail(email);
  if (!EMAIL_RE.test(e)) throw new UserError(`ADMIN_EMAIL "${email}" doesn't look like an email address`);
  const r = await db.query<User>(
    `INSERT INTO users (email, role, status) VALUES ($1, 'admin', 'active')
     ON CONFLICT (email) DO UPDATE SET role = 'admin', status = 'active'
     RETURNING ${COLUMNS}`,
    [e]
  );
  return r.rows[0];
}

/**
 * Dev mode only: makes sure the fake dev user exists and is active, so local
 * runs and E2E tests can use any email without inviting it first.
 */
export async function ensureDevUser(db: Db, email: string): Promise<void> {
  await db.query(
    `INSERT INTO users (email, status) VALUES ($1, 'active') ON CONFLICT (email) DO NOTHING`,
    [normalizeEmail(email)]
  );
}
