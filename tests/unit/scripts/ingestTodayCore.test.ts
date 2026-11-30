import { describe, it, expect } from "vitest";
import { runIngestToday, type IngestTodayDeps } from "../../../scripts/jobs/ingestTodayCore";
import type { IngestResult } from "../../../scripts/jobs/ingestDate";

const DATE = "2026-12-25";

function result(status: IngestResult["status"], extra: Partial<IngestResult> = {}): IngestResult {
  return {
    date: DATE, status, recorded: status === "no-issue",
    written: status === "written" ? [{ name: "TLDR", file: "tldr.json", articles: 3 }] : [],
    failed: status === "failed" ? [{ name: "TLDR", reason: "HTTP 403" }] : [],
    ...extra,
  };
}

function harness(r: IngestResult, publishImpl: () => any = () => "pushed") {
  const published: string[] = [];
  const lines: string[] = [];
  const deps: IngestTodayDeps = {
    ingest: async () => r,
    publish: (m) => { published.push(m); return publishImpl(); },
    checkPublish: () => {},
    log: (l) => lines.push(l),
  };
  return { deps, published, lines, text: () => lines.join("\n") };
}

describe("runIngestToday", () => {
  it("publishes the written day and exits 0", async () => {
    const h = harness(result("written"));
    expect(await runIngestToday(DATE, h.deps)).toBe(0);
    expect(h.published).toEqual([`chore: update TLDR archive for ${DATE}`]);
  });

  it("lists editions that failed alongside written ones", async () => {
    const h = harness(result("written", { failed: [{ name: "TLDR AI", reason: "timeout" }] }));
    expect(await runIngestToday(DATE, h.deps)).toBe(0);
    expect(h.text()).toContain("⚠ 1 edition(s) failed to fetch: TLDR AI (timeout)");
  });

  it("exits 2 without publishing when tldr.tech couldn't be reached", async () => {
    const h = harness(result("failed"));
    expect(await runIngestToday(DATE, h.deps)).toBe(2);
    expect(h.published).toEqual([]);
    expect(h.text()).toContain("FETCH FAILED");
  });

  it("exits 1 when the git push fails after writing", async () => {
    const h = harness(result("written"), () => { throw new Error("push rejected"); });
    expect(await runIngestToday(DATE, h.deps)).toBe(1);
    expect(h.text()).toContain("Git push failed: push rejected");
  });

  it("commits a newly recorded holiday before exiting with the quiet-day code (#16)", async () => {
    const h = harness(result("no-issue"));
    expect(await runIngestToday(DATE, h.deps)).toBe(1);
    expect(h.published).toEqual([`chore: record TLDR no-issue day ${DATE}`]);
    expect(h.text()).toContain("No editions published");
  });

  it("doesn't publish when nothing was recorded (today, not out yet)", async () => {
    const h = harness(result("no-issue", { recorded: false }));
    expect(await runIngestToday(DATE, h.deps)).toBe(1);
    expect(h.published).toEqual([]);
    expect(h.text()).toContain("No editions published");
  });

  it("reports a failed push of the holiday record as a git error, not a quiet day (#16)", async () => {
    const h = harness(result("no-issue"), () => { throw new Error("push rejected"); });
    expect(await runIngestToday(DATE, h.deps)).toBe(1);
    expect(h.published).toHaveLength(1);
    // The workflow treats "No editions published" + exit 1 as success; a failed push must not say it.
    expect(h.text()).not.toContain("No editions published");
    expect(h.text()).toContain("Git push failed: push rejected");
  });

  it("stops before fetching when publishing isn't possible from this branch (#18)", async () => {
    let ingested = false;
    const h = harness(result("written"));
    h.deps.ingest = async () => { ingested = true; return result("written"); };
    h.deps.checkPublish = () => { throw new Error('Refusing to publish from branch "Voyager-Migration"'); };
    expect(await runIngestToday(DATE, h.deps)).toBe(1);
    expect(ingested).toBe(false);
    expect(h.published).toEqual([]);
    expect(h.text()).not.toContain("No editions published");
  });
});
