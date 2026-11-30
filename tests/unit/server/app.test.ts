import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { Db } from "../../../server/db";
import { createApp } from "../../../server/app";
import type { Authenticator } from "../../../server/auth";
import { inviteUser, disableUser, ensureAdmin } from "../../../server/users";
import { cleanArticle } from "../../../server/api";
import { freshDb, listen } from "./helpers";

// Requests authenticate as whatever email is in the X-Test-User header;
// no header = unauthenticated. The real token checks are in auth.test.ts.
const testAuth: Authenticator = async (req) => {
  const email = req.header("x-test-user");
  return email ? { ok: true, email } : { ok: false, reason: "missing access token" };
};

let db: Db;
let base: string;
let stop: () => Promise<void>;
let dist: string;

const article = (n: number, extra: Record<string, unknown> = {}) => ({
  url: `https://example.com/${n}`, title: `Story ${n}`, summary: `Summary ${n}`,
  edition: "TLDR AI", date: "2026-11-27", day: "Friday", ...extra,
});

async function call(method: string, p: string, opts: { user?: string; body?: unknown } = {}) {
  const res = await fetch(base + p, {
    method,
    headers: { ...(opts.user ? { "x-test-user": opts.user } : {}), ...(opts.body ? { "content-type": "application/json" } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = undefined; }
  return { status: res.status, json, text, type: res.headers.get("content-type") ?? "" };
}

beforeAll(async () => {
  db = await freshDb();
  dist = fs.mkdtempSync(path.join(os.tmpdir(), "tldr-dist-"));
  fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>TLDR Reader</title>");
  fs.mkdirSync(path.join(dist, "assets"));
  fs.writeFileSync(path.join(dist, "assets", "app.js"), "console.log(1)");
  const app = createApp({
    db, authenticate: testAuth, devMode: false, distDir: dist,
    archiveDir: path.resolve(__dirname, "../../fixtures/archive"), log: () => {},
  });
  ({ url: base, stop } = await listen(app));
});

afterAll(async () => {
  await stop();
  await db.close();
  fs.rmSync(dist, { recursive: true, force: true });
});

let n = 0;
let user: string;
beforeEach(async () => {
  user = `user${++n}@x.test`;
  await inviteUser(db, user);
});

describe("gates", () => {
  it("answers /healthz without auth", async () => {
    expect((await call("GET", "/healthz")).json).toEqual({ ok: true });
  });

  it("401s every other path without a valid Access token", async () => {
    for (const p of ["/", "/api/me", "/data/archive/manifest-2026.json", "/assets/app.js"]) {
      expect((await call("GET", p)).status).toBe(401);
    }
  });

  it("403s an email that passed Access but was never invited", async () => {
    const r = await call("GET", "/api/me", { user: "stranger@x.test" });
    expect(r.status).toBe(403);
    expect(r.json).toEqual({ error: "not-invited", message: "Your account isn't active. Ask Bob for an invite." });
  });

  it("403s a disabled user", async () => {
    await disableUser(db, user);
    expect((await call("GET", "/api/userstate", { user })).json.error).toBe("disabled");
  });

  it("still serves the app shell to a not-invited user, so the page can explain", async () => {
    expect((await call("GET", "/", { user: "stranger@x.test" })).status).toBe(200);
  });
});

describe("GET /api/me", () => {
  it("returns the user and activates an invited account", async () => {
    expect((await call("GET", "/api/me", { user })).json).toEqual({ email: user, displayName: null, role: "member" });
    const row = (await db.query("SELECT status, last_seen_at FROM users WHERE email = $1", [user])).rows[0];
    expect(row.status).toBe("active");
    expect(row.last_seen_at).not.toBeNull();
  });

  it("reports the admin role", async () => {
    await ensureAdmin(db, user);
    expect((await call("GET", "/api/me", { user })).json.role).toBe("admin");
  });
});

describe("/api/userstate", () => {
  it("starts empty", async () => {
    expect((await call("GET", "/api/userstate", { user })).json).toEqual({ flagged: [] });
  });

  it("flags, marks read, and unflags", async () => {
    let r = await call("POST", "/api/userstate", { user, body: { action: "flag", article: article(1) } });
    expect(r.json.flagged).toEqual([expect.objectContaining({
      url: "https://example.com/1", title: "Story 1", summary: "Summary 1", edition: "TLDR AI",
      date: "2026-11-27", day: "Friday", isRead: false, flaggedAt: expect.any(String),
    })]);

    r = await call("POST", "/api/userstate", { user, body: { action: "read", url: "https://example.com/1", isRead: true } });
    expect(r.json.flagged[0].isRead).toBe(true);

    r = await call("POST", "/api/userstate", { user, body: { action: "unflag", url: "https://example.com/1" } });
    expect(r.json.flagged).toEqual([]);
  });

  it("ignores flagging the same article twice", async () => {
    await call("POST", "/api/userstate", { user, body: { action: "flag", article: article(1) } });
    const r = await call("POST", "/api/userstate", { user, body: { action: "flag", article: article(1, { title: "Changed" }) } });
    expect(r.json.flagged).toHaveLength(1);
    expect(r.json.flagged[0].title).toBe("Story 1");
  });

  it("keeps each user's list separate", async () => {
    const other = `other${n}@x.test`;
    await inviteUser(db, other);
    await call("POST", "/api/userstate", { user, body: { action: "flag", article: article(1) } });
    expect((await call("GET", "/api/userstate", { user: other })).json.flagged).toEqual([]);
  });

  it("keeps both flags when two requests arrive at once", async () => {
    await Promise.all([1, 2, 3].map((i) => call("POST", "/api/userstate", { user, body: { action: "flag", article: article(i) } })));
    expect((await call("GET", "/api/userstate", { user })).json.flagged).toHaveLength(3);
  });

  it.each([
    [{ action: "flag" }],
    [{ action: "flag", article: { url: "javascript:alert(1)", title: "x" } }],
    [{ action: "flag", article: { url: "https://x.com" } }],
    [{ action: "unflag" }],
    [{ action: "read", isRead: true }],
    [{ action: "explode" }],
    [{}],
  ])("400s %j", async (body) => {
    expect((await call("POST", "/api/userstate", { user, body })).status).toBe(400);
  });

  it("400s malformed JSON", async () => {
    const res = await fetch(base + "/api/userstate", { method: "POST", headers: { "x-test-user": user, "content-type": "application/json" }, body: "{oops" });
    expect(res.status).toBe(400);
  });
});

describe("/api/savedarticles", () => {
  it("saves and unsaves", async () => {
    let r = await call("POST", "/api/savedarticles", { user, body: { action: "save", article: article(7) } });
    expect(r.json.saved).toEqual([expect.objectContaining({ url: "https://example.com/7", date: "2026-11-27", savedAt: expect.any(String) })]);
    expect((await call("GET", "/api/savedarticles", { user })).json.saved).toHaveLength(1);
    r = await call("POST", "/api/savedarticles", { user, body: { action: "unsave", url: "https://example.com/7" } });
    expect(r.json.saved).toEqual([]);
  });

  it("400s an unknown action", async () => {
    expect((await call("POST", "/api/savedarticles", { user, body: { action: "star" } })).status).toBe(400);
  });
});

describe("static files", () => {
  it("serves archive JSON from ARCHIVE_DIR", async () => {
    const r = await call("GET", "/data/archive/manifest-2027.json", { user });
    expect(r.status).toBe(200);
    expect(r.json.year).toBe(2027);
  });

  it("404s a missing archive file instead of returning the app shell", async () => {
    expect((await call("GET", "/data/archive/2030/2030-01-01/manifest.json", { user })).status).toBe(404);
  });

  it("doesn't escape the archive folder", async () => {
    const r = await call("GET", "/data/archive/..%2f..%2fpackage.json", { user });
    expect([403, 404]).toContain(r.status);
    expect(r.text).not.toContain("tldr-reader");
  });

  it("serves built assets and falls back to index.html for app routes", async () => {
    expect((await call("GET", "/assets/app.js", { user })).text).toBe("console.log(1)");
    const r = await call("GET", "/saved", { user });
    expect(r.status).toBe(200);
    expect(r.text).toContain("<title>TLDR Reader</title>");
  });

  it("404s unknown API routes as JSON", async () => {
    const r = await call("GET", "/api/nothing", { user });
    expect(r.status).toBe(404);
    expect(r.json).toEqual({ error: "not-found" });
  });
});

describe("cleanArticle", () => {
  it("keeps valid fields and nulls malformed optional ones", () => {
    expect(cleanArticle({ url: "https://x.com/a", title: "T", date: "27/11/2026", summary: 5, edition: "" })).toEqual({
      url: "https://x.com/a", title: "T", summary: null, edition: null, date: null, day: null,
    });
  });

  it("rejects missing url/title or a non-http url", () => {
    expect(cleanArticle(null)).toBeNull();
    expect(cleanArticle({ title: "T" })).toBeNull();
    expect(cleanArticle({ url: "https://x.com", title: "   " })).toBeNull();
    expect(cleanArticle({ url: "ftp://x.com", title: "T" })).toBeNull();
  });
});
