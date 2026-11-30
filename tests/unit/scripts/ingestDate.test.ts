import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { useTempArchive } from "./tempArchive";
import { ingestDate } from "../../../scripts/jobs/ingestDate";
import { EDITIONS } from "../../../scripts/config/newsletters";
import { addNoIssueDate, readNoIssueDates } from "../../../scripts/archive/noIssueList";
import type { FetchResult } from "../../../scripts/scraper/fetchIssue";

const HTML = fs.readFileSync(path.resolve(__dirname, "../../fixtures/html/edition.html"), "utf8");
const noSleep = async () => {};
const quiet = () => {};

let archive: ReturnType<typeof useTempArchive>;
beforeEach(() => { archive = useTempArchive(); });
afterEach(() => archive.cleanup());

function fetchBy(map: Record<string, FetchResult>, fallback: FetchResult) {
  return async (slug: string) => map[slug] ?? fallback;
}

describe("ingestDate", () => {
  it("writes published editions and both manifests", async () => {
    const result = await ingestDate("2026-11-23", {
      fetchIssue: fetchBy({ tech: { kind: "ok", html: HTML }, ai: { kind: "ok", html: HTML } }, { kind: "not-published" }),
      sleep: noSleep, log: quiet,
    });

    expect(result.status).toBe("written");
    expect(result.written.map((w) => w.name)).toEqual(["TLDR", "TLDR AI"]);
    expect(archive.read("2026/2026-11-23/tldr.json").articles).toHaveLength(2); // sponsor filtered out
    expect(archive.read("2026/2026-11-23/manifest.json").editions).toHaveLength(2);
    expect(archive.read("manifest-2026.json").weeks[0].days.monday).toBe("2026-11-23");
  });

  it("records a past holiday when every edition is not published", async () => {
    const result = await ingestDate("2026-12-25", { fetchIssue: fetchBy({}, { kind: "not-published" }), sleep: noSleep, log: quiet, today: "2026-12-28" });
    expect(result.status).toBe("no-issue");
    expect(result.recorded).toBe(true);
    expect(readNoIssueDates().has("2026-12-25")).toBe(true);
    expect(archive.exists("manifest-2026.json")).toBe(false);
  });

  it("doesn't record today as no-issue, because the newsletters may not be out yet (#15)", async () => {
    const result = await ingestDate("2026-11-30", { fetchIssue: fetchBy({}, { kind: "not-published" }), sleep: noSleep, log: quiet, today: "2026-11-30" });
    expect([...readNoIssueDates()]).toEqual([]);
    expect(result.status).toBe("no-issue");
    expect(result.recorded).toBe(false);
  });

  it("records yesterday, the most recent finished day (#15)", async () => {
    const result = await ingestDate("2026-11-27", { fetchIssue: fetchBy({}, { kind: "not-published" }), sleep: noSleep, log: quiet, today: "2026-11-28" });
    expect(result.recorded).toBe(true);
    expect(readNoIssueDates().has("2026-11-27")).toBe(true);
  });

  it("doesn't record anything when fetches failed", async () => {
    const result = await ingestDate("2026-11-24", {
      fetchIssue: fetchBy({ tech: { kind: "error", reason: "HTTP 403" } }, { kind: "not-published" }),
      sleep: noSleep, log: quiet,
    });
    expect(result.status).toBe("failed");
    expect(result.failed).toEqual([{ name: "TLDR", reason: "HTTP 403" }]);
    expect(readNoIssueDates().size).toBe(0);
    expect(archive.exists("2026")).toBe(false);
  });

  it("keeps the day when some editions fail, and reports which", async () => {
    const result = await ingestDate("2026-11-23", {
      fetchIssue: fetchBy({ tech: { kind: "ok", html: HTML }, ai: { kind: "error", reason: "timeout" } }, { kind: "not-published" }),
      sleep: noSleep, log: quiet,
    });
    expect(result.status).toBe("written");
    expect(result.failed).toEqual([{ name: "TLDR AI", reason: "timeout" }]);
  });

  it("treats a page with only sponsored items as no articles", async () => {
    const sponsorOnly = `<a href="https://x.com"><h3>We're hiring!</h3></a><div class="newsletter-html">Jobs</div>`;
    const result = await ingestDate("2026-11-23", { fetchIssue: fetchBy({}, { kind: "ok", html: sponsorOnly }), sleep: noSleep, log: quiet });
    expect(result.status).toBe("no-issue");
  });

  it("takes a date off the no-issue list when it turns out to have an issue", async () => {
    addNoIssueDate("2026-11-26");
    await ingestDate("2026-11-26", { fetchIssue: fetchBy({ tech: { kind: "ok", html: HTML } }, { kind: "not-published" }), sleep: noSleep, log: quiet });
    expect(readNoIssueDates().has("2026-11-26")).toBe(false);
  });

  it("asks for every configured edition, pausing only after written ones", async () => {
    const asked: string[] = [];
    let pauses = 0;
    await ingestDate("2026-11-23", {
      fetchIssue: async (slug) => { asked.push(slug); return slug === "tech" ? { kind: "ok", html: HTML } : { kind: "not-published" }; },
      sleep: async () => { pauses++; }, log: quiet,
    });
    expect(asked).toEqual(EDITIONS.map((e) => e.slug));
    expect(pauses).toBe(1);
  });
});
