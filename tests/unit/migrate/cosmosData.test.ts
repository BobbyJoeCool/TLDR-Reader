import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Db } from "../../../server/db";
import { freshDb } from "../server/helpers";
import { ensureAdmin } from "../../../server/users";
import { exportUserState, summarize, parseMappings, importDocs, type CosmosDoc } from "../../../scripts/migrate/cosmosData";

const bobDoc: CosmosDoc = {
  id: "azure-bob", userId: "azure-bob",
  flagged: [
    { url: "https://e.com/1", title: "One", summary: "S1", edition: "TLDR", date: "2026-11-02", day: "Monday", isRead: true, flaggedAt: "2026-11-02T15:00:00.000Z" },
    { url: "https://e.com/2", title: "Two", summary: "S2", edition: "TLDR AI", date: "2026-11-03", day: "Tuesday", isRead: false, flaggedAt: "2026-11-03T15:00:00.000Z" },
    { url: "not-a-url", title: "Broken" },
  ],
  saved: [{ url: "https://e.com/9", title: "Nine", summary: "S9", edition: "TLDR", date: "2026-10-01", savedAt: "2026-10-01T12:00:00.000Z" }],
};

describe("exportUserState", () => {
  it("drops Cosmos system fields and defaults missing lists", async () => {
    const container = { items: { readAll: () => ({ fetchAll: async () => ({ resources: [
      { ...bobDoc, _rid: "x", _etag: "y", _ts: 1 },
      { id: "u2", userId: "u2", flagged: [] },
      { id: "junk" },
    ] }) }) } };
    const docs = await exportUserState(container);
    expect(docs).toHaveLength(2);
    expect(docs[0]).not.toHaveProperty("_rid");
    expect(docs[1]).toEqual({ id: "u2", userId: "u2", flagged: [], saved: [] });
  });
});

describe("summarize", () => {
  it("lists counts per user", () => {
    expect(summarize([bobDoc])).toBe("azure-bob  flagged=3  saved=1");
    expect(summarize([])).toBe("No user documents found.");
  });
});

describe("parseMappings", () => {
  it("reads the file and mappings", () => {
    const { file, map } = parseMappings(["export.json", "--map", "azure-bob=Bob@Example.com", "--map=u2=friend@x.test"]);
    expect(file).toBe("export.json");
    expect([...map]).toEqual([["azure-bob", "bob@example.com"], ["u2", "friend@x.test"]]);
  });

  it.each([
    [["--map", "a=b@x.test"], /Give the export file/],
    [["f.json"], /at least one --map/],
    [["f.json", "--map", "nope"], /--map needs/],
    [["f.json", "--map", "=a@x.test"], /--map needs/],
    [["f.json", "--bogus"], /Unknown option/],
    [["f.json", "g.json", "--map", "a=b@x.test"], /Unexpected argument/],
  ])("rejects %j", (argv, msg) => {
    expect(() => parseMappings(argv as string[])).toThrow(msg);
  });
});

describe("importDocs", () => {
  let db: Db;
  beforeEach(async () => { db = await freshDb(); });
  afterEach(async () => { await db.close(); });

  it("imports mapped users, keeps timestamps and read state, and skips unusable items", async () => {
    await ensureAdmin(db, "bob@example.com");
    const report = await importDocs(db, [bobDoc, { userId: "stranger", flagged: [{ url: "https://e.com/x", title: "X" }] }],
      new Map([["azure-bob", "bob@example.com"]]));

    expect(report.users).toEqual([{ email: "bob@example.com", flagged: 2, saved: 1, skipped: 1 }]);
    expect(report.unmapped).toEqual(["stranger"]);

    const flagged = (await db.query(`SELECT url, is_read, flagged_at, date::text AS date FROM flagged ORDER BY url`)).rows;
    expect(flagged.map((r: any) => [r.url, r.is_read, r.date])).toEqual([
      ["https://e.com/1", true, "2026-11-02"], ["https://e.com/2", false, "2026-11-03"],
    ]);
    expect(new Date(flagged[0].flagged_at).toISOString()).toBe("2026-11-02T15:00:00.000Z");
    // The admin row is reused, not duplicated or downgraded.
    expect((await db.query(`SELECT role, status FROM users`)).rows).toEqual([{ role: "admin", status: "active" }]);
  });

  it("is safe to run twice", async () => {
    const map = new Map([["azure-bob", "bob@example.com"]]);
    await importDocs(db, [bobDoc], map);
    const second = await importDocs(db, [bobDoc], map);
    expect(second.users[0]).toMatchObject({ flagged: 0, saved: 0 });
    expect((await db.query(`SELECT count(*)::int AS n FROM flagged`)).rows[0].n).toBe(2);
  });

  it("creates a missing mapped user as invited", async () => {
    await importDocs(db, [bobDoc], new Map([["azure-bob", "new@x.test"]]));
    expect((await db.query(`SELECT status FROM users WHERE email = 'new@x.test'`)).rows[0].status).toBe("invited");
  });

  it("falls back to now() for a missing or invalid timestamp", async () => {
    const doc: CosmosDoc = { userId: "u", flagged: [{ url: "https://e.com/z", title: "Z", flaggedAt: "yesterday" }] };
    await importDocs(db, [doc], new Map([["u", "u@x.test"]]));
    expect((await db.query(`SELECT flagged_at FROM flagged`)).rows[0].flagged_at).toBeInstanceOf(Date);
  });
});
