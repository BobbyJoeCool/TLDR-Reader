import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Db } from "../../../server/db";
import { freshDb } from "./helpers";
import {
  checkUser, inviteUser, disableUser, enableUser, ensureAdmin, ensureDevUser, findUser, listUsers, touchUser, UserError,
} from "../../../server/users";
import { runUsersCommand } from "../../../server/usersCommand";
import { runMigrations, prepareDatabase } from "../../../server/migrate";

let db: Db;
beforeEach(async () => { db = await freshDb(); });
afterEach(async () => { await db.close(); });

describe("user gate", () => {
  it("rejects an email with no row", async () => {
    expect(await checkUser(db, "stranger@x.test")).toEqual({ ok: false, reason: "not-invited" });
  });

  it("activates an invited user on first sign-in", async () => {
    await inviteUser(db, "friend@x.test");
    const r = await checkUser(db, "friend@x.test");
    expect(r.ok && r.user.status).toBe("active");
    expect((await findUser(db, "friend@x.test"))?.status).toBe("active");
  });

  it("rejects a disabled user", async () => {
    await inviteUser(db, "friend@x.test");
    await disableUser(db, "friend@x.test");
    expect(await checkUser(db, "friend@x.test")).toEqual({ ok: false, reason: "disabled" });
  });

  it("matches emails case-insensitively", async () => {
    await inviteUser(db, "Friend@X.test");
    expect((await checkUser(db, "FRIEND@x.TEST")).ok).toBe(true);
  });
});

describe("user management", () => {
  it("re-inviting a disabled user makes them invited again; an active user stays active", async () => {
    await inviteUser(db, "a@x.test");
    await disableUser(db, "a@x.test");
    expect((await inviteUser(db, "a@x.test")).status).toBe("invited");
    await checkUser(db, "a@x.test");
    expect((await inviteUser(db, "a@x.test")).status).toBe("active");
  });

  it("rejects an invalid email", async () => {
    await expect(inviteUser(db, "not-an-email")).rejects.toThrow(UserError);
  });

  it("errors when disabling or enabling someone who doesn't exist", async () => {
    await expect(disableUser(db, "ghost@x.test")).rejects.toThrow(/No user/);
    await expect(enableUser(db, "ghost@x.test")).rejects.toThrow(/No user/);
  });

  it("ensureAdmin creates or promotes, and is idempotent", async () => {
    await inviteUser(db, "bob@x.test");
    await disableUser(db, "bob@x.test");
    await ensureAdmin(db, "Bob@X.test");
    await ensureAdmin(db, "bob@x.test");
    const users = await listUsers(db);
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ email: "bob@x.test", role: "admin", status: "active" });
  });

  it("ensureDevUser creates an active user but doesn't re-enable a disabled one", async () => {
    await ensureDevUser(db, "dev@local.test");
    expect((await findUser(db, "dev@local.test"))?.status).toBe("active");
    await disableUser(db, "dev@local.test");
    await ensureDevUser(db, "dev@local.test");
    expect((await findUser(db, "dev@local.test"))?.status).toBe("disabled");
  });

  it("touchUser records last sign-in", async () => {
    const u = await ensureAdmin(db, "bob@x.test");
    expect(u.lastSeenAt).toBeNull();
    await touchUser(db, u.id);
    expect((await findUser(db, "bob@x.test"))?.lastSeenAt).toBeInstanceOf(Date);
  });
});

describe("migrations", () => {
  it("apply once and are skipped after that", async () => {
    expect(await runMigrations(db)).toEqual([]); // freshDb already ran them
    const tables = (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)).rows.map((r: any) => r.tablename);
    expect(tables).toEqual(["flagged", "saved", "schema_migrations", "users"]);
  });

  it("prepareDatabase seeds the admin", async () => {
    await prepareDatabase(db, "bob@x.test");
    expect((await findUser(db, "bob@x.test"))?.role).toBe("admin");
  });
});

describe("npm run users", () => {
  const run = async (...argv: string[]) => {
    const out: string[] = [];
    const code = await runUsersCommand(db, argv, (s) => out.push(s));
    return { code, out: out.join("\n") };
  };

  it("invites, lists, disables and enables", async () => {
    expect((await run("invite", "friend@x.test")).out).toMatch(/friend@x.test is invited/);
    expect((await run("list")).out).toMatch(/friend@x\.test\s+member\s+invited\s+never/);
    expect((await run("disable", "friend@x.test")).out).toBe("friend@x.test is now disabled.");
    expect((await run("enable", "friend@x.test")).out).toBe("friend@x.test is now active.");
  });

  it("says when there are no users", async () => {
    expect((await run("list")).out).toBe("No users yet.");
  });

  it("returns 1 for an unknown user and 64 for bad usage", async () => {
    expect((await run("disable", "ghost@x.test")).code).toBe(1);
    expect((await run("invite")).code).toBe(64);
    expect((await run("delete", "a@x.test")).code).toBe(64);
    expect((await run()).code).toBe(64);
    expect((await run("--help")).code).toBe(0);
  });
});
