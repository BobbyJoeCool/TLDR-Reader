import { describe, it, expect } from "vitest";
import {
  parseArgs, planBackfill, weekdaysBetween, isValidDate, commitMessage, runBackfill, UsageError,
  type BackfillOptions,
} from "../../../scripts/jobs/backfillCore";
import type { IngestResult } from "../../../scripts/jobs/ingestDate";

const base: BackfillOptions = { dates: [], dryRun: false, recheck: false };
const ctx = (archived: string[] = [], noIssue: string[] = [], today = "2026-11-29") => ({
  today, archived: new Set(archived), noIssue: new Set(noIssue),
});

describe("parseArgs", () => {
  it("reads flags in both --flag value and --flag=value forms", () => {
    expect(parseArgs(["--dry-run", "--from", "2026-11-01", "--to=2026-11-20", "--recheck"])).toEqual({
      dates: [], dryRun: true, recheck: true, from: "2026-11-01", to: "2026-11-20",
    });
  });

  it("collects positional dates", () => {
    expect(parseArgs(["2026-11-23", "2026-11-24"])).toMatchObject({ dates: ["2026-11-23", "2026-11-24"] });
  });

  it("returns help", () => {
    expect(parseArgs(["-h"])).toBe("help");
    expect(parseArgs(["--help"])).toBe("help");
  });

  it.each([
    [["--bogus"], /Unknown option/],
    [["--from"], /needs a value/],
    [["--from", "--dry-run"], /needs a value/],
    [["--days", "0"], /--days must be/],
    [["--days", "two"], /--days must be/],
  ])("rejects %j", (argv, msg) => {
    expect(() => parseArgs(argv as string[])).toThrow(msg);
  });

  it("reads --days", () => {
    expect(parseArgs(["--days", "14"])).toMatchObject({ days: 14 });
  });
});

describe("isValidDate", () => {
  it("accepts real dates and rejects impossible ones", () => {
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("2026-1-01")).toBe(false);
  });
});

describe("weekdaysBetween", () => {
  it("skips weekends", () => {
    expect(weekdaysBetween("2026-11-20", "2026-11-24")).toEqual(["2026-11-20", "2026-11-23", "2026-11-24"]);
  });

  it("crosses a year boundary", () => {
    expect(weekdaysBetween("2026-12-31", "2027-01-04")).toEqual(["2026-12-31", "2027-01-01", "2027-01-04"]);
  });

  it("returns one day for a one-day weekday range and nothing for a weekend", () => {
    expect(weekdaysBetween("2026-11-23", "2026-11-23")).toEqual(["2026-11-23"]);
    expect(weekdaysBetween("2026-11-28", "2026-11-29")).toEqual([]);
  });
});

describe("planBackfill", () => {
  it("finds weekdays that are neither archived nor known holidays", () => {
    const plan = planBackfill({ ...base, from: "2026-11-23", to: "2026-11-27" },
      ctx(["2026-11-25", "2026-11-27"], ["2026-11-26"]));
    expect(plan.dates).toEqual(["2026-11-23", "2026-11-24"]);
    expect(plan.range).toEqual({ from: "2026-11-23", to: "2026-11-27" });
  });

  it("retries known holidays with --recheck", () => {
    const plan = planBackfill({ ...base, from: "2026-11-26", to: "2026-11-26", recheck: true }, ctx([], ["2026-11-26"]));
    expect(plan.dates).toEqual(["2026-11-26"]);
  });

  it("defaults to the archive start through today", () => {
    const plan = planBackfill(base, ctx([], [], "2026-06-12"));
    expect(plan.range).toEqual({ from: "2026-06-10", to: "2026-06-12" });
    expect(plan.dates).toEqual(["2026-06-10", "2026-06-11", "2026-06-12"]);
  });

  it("--days 14 looks back 14 calendar days including today", () => {
    const plan = planBackfill({ ...base, days: 14 }, ctx([], [], "2026-11-27"));
    expect(plan.range).toEqual({ from: "2026-11-14", to: "2026-11-27" });
    expect(plan.dates).toHaveLength(10);
  });

  it("--days is clamped to the archive start", () => {
    const plan = planBackfill({ ...base, days: 30 }, ctx([], [], "2026-06-11"));
    expect(plan.range?.from).toBe("2026-06-10");
  });

  it("on a normal day, --days 14 only fetches today", () => {
    const archived = weekdaysBetween("2026-11-14", "2026-11-26");
    expect(planBackfill({ ...base, days: 14 }, ctx(archived, [], "2026-11-27")).dates).toEqual(["2026-11-27"]);
  });

  it("fetches explicit dates even when archived, sorted and de-duplicated", () => {
    const plan = planBackfill({ ...base, dates: ["2026-11-24", "2026-11-23", "2026-11-24"] }, ctx(["2026-11-23"]));
    expect(plan.dates).toEqual(["2026-11-23", "2026-11-24"]);
    expect(plan.range).toBeNull();
  });

  it.each([
    [{ dates: ["2026-06-09"] }, /before the archive starts/],
    [{ from: "2026-01-01" }, /before the archive starts/],
    [{ dates: ["2026-12-01"] }, /in the future/],
    [{ to: "2026-12-01" }, /in the future/],
    [{ dates: ["2026-02-30"] }, /isn't a valid/],
    [{ from: "2026-11-20", to: "2026-11-10" }, /is after/],
    [{ dates: ["2026-11-23"], from: "2026-11-01" }, /not both/],
    [{ days: 3, from: "2026-11-01" }, /can't be combined/],
  ])("rejects %j", (extra, msg) => {
    expect(() => planBackfill({ ...base, ...extra } as BackfillOptions, ctx())).toThrow(msg);
    expect(() => planBackfill({ ...base, ...extra } as BackfillOptions, ctx())).toThrow(UsageError);
  });
});

describe("commitMessage", () => {
  it("matches the daily job for one date", () => {
    expect(commitMessage(["2026-11-23"])).toBe("chore: update TLDR archive for 2026-11-23");
  });
  it("lists a few dates", () => {
    expect(commitMessage(["2026-11-23", "2026-11-24"])).toBe("chore: backfill TLDR archive for 2026-11-23, 2026-11-24");
  });
  it("summarises many dates", () => {
    const dates = weekdaysBetween("2026-11-02", "2026-11-13");
    expect(commitMessage(dates)).toBe("chore: backfill TLDR archive for 10 days (2026-11-02 to 2026-11-13)");
  });
});

describe("runBackfill", () => {
  const result = (date: string, status: IngestResult["status"], recorded = status === "no-issue"): IngestResult => ({
    date, status, recorded,
    written: status === "written" ? [{ name: "TLDR", file: "tldr.json", articles: 3 }] : [],
    failed: status === "failed" ? [{ name: "TLDR", reason: "HTTP 403" }] : [],
  });

  function harness(statuses: Record<string, IngestResult["status"]>, publishImpl?: () => any) {
    const ingested: string[] = [];
    const published: string[] = [];
    const lines: string[] = [];
    let pauses = 0;
    const deps = {
      today: "2026-11-27",
      archived: new Set(weekdaysBetween("2026-06-10", "2026-11-20")),
      noIssue: new Set<string>(),
      ingest: async (d: string) => { ingested.push(d); return result(d, statuses[d] ?? "written"); },
      publish: (m: string) => { published.push(m); return publishImpl ? publishImpl() : "pushed"; },
      checkPublish: () => {},
      sleep: async () => { pauses++; },
      log: (l: string) => lines.push(l),
    };
    return { deps, ingested, published, lines, pauses: () => pauses };
  }

  it("fills each gap in order and publishes once", async () => {
    const h = harness({ "2026-11-26": "no-issue" });
    const report = await runBackfill(base, h.deps);
    expect(h.ingested).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]);
    expect(h.published).toEqual(["chore: backfill TLDR archive for 2026-11-23, 2026-11-24, 2026-11-25, 2026-11-27"]);
    expect(h.pauses()).toBe(4); // between dates, not before the first
    expect(report.exitCode).toBe(0);
    expect(h.lines).toContain("  — 2026-11-26  no issue (recorded)");
  });

  it("fetches and publishes nothing on a dry run", async () => {
    const h = harness({});
    const report = await runBackfill({ ...base, dryRun: true }, h.deps);
    expect(h.ingested).toEqual([]);
    expect(h.published).toEqual([]);
    expect(report.plan.dates).toHaveLength(5);
    expect(report.exitCode).toBe(0);
  });

  it("does nothing when there are no gaps", async () => {
    const h = harness({});
    h.deps.archived = new Set(weekdaysBetween("2026-06-10", "2026-11-27"));
    const report = await runBackfill(base, h.deps);
    expect(h.ingested).toEqual([]);
    expect(report.exitCode).toBe(0);
    expect(h.lines[0]).toMatch(/No missing weekdays/);
  });

  it("exits 2 when a date failed, but still publishes the rest", async () => {
    const h = harness({ "2026-11-24": "failed" });
    const report = await runBackfill(base, h.deps);
    expect(report.exitCode).toBe(2);
    expect(h.published).toHaveLength(1);
    expect(h.published[0]).not.toContain("2026-11-24");
    expect(h.lines).toContain("  ✗ 2026-11-24  fetch failed (HTTP 403)");
  });

  it("doesn't publish when every date failed", async () => {
    const h = harness({});
    h.deps.ingest = async (d: string) => { h.ingested.push(d); return result(d, "failed"); };
    const report = await runBackfill(base, h.deps);
    expect(h.published).toEqual([]);
    expect(report.exitCode).toBe(2);
  });

  it("publishes newly recorded holidays even when nothing was written", async () => {
    const h = harness({});
    h.deps.ingest = async (d: string) => result(d, "no-issue");
    await runBackfill({ ...base, dates: ["2026-11-26"] }, h.deps);
    expect(h.published).toEqual(["chore: record TLDR no-issue days 2026-11-26"]);
  });

  it("doesn't record or publish today when its newsletters aren't out yet (#15)", async () => {
    const h = harness({});
    h.deps.ingest = async (d: string) => { h.ingested.push(d); return result(d, "no-issue", false); };
    const report = await runBackfill({ ...base, dates: ["2026-11-27"] }, h.deps);
    expect(h.published).toEqual([]);
    expect(report.exitCode).toBe(0);
    expect(h.lines).toContain("  — 2026-11-27  not published yet (today, not recorded; the next run checks again)");
  });

  it("stops before fetching anything when publishing isn't possible from this branch (#18)", async () => {
    const h = harness({});
    h.deps.checkPublish = () => { throw new Error('Refusing to publish from branch "Voyager-Migration"'); };
    const report = await runBackfill(base, h.deps);
    expect(h.ingested).toEqual([]);
    expect(h.published).toEqual([]);
    expect(report.exitCode).toBe(1);
    expect(h.lines.join("\n")).toContain('branch "Voyager-Migration"');
  });

  it("allows a dry run on any branch (#18)", async () => {
    const h = harness({});
    h.deps.checkPublish = () => { throw new Error("not main"); };
    const report = await runBackfill({ ...base, dryRun: true }, h.deps);
    expect(report.exitCode).toBe(0);
  });

  it("exits 1 when the git publish fails", async () => {
    const h = harness({}, () => { throw new Error("push rejected"); });
    const report = await runBackfill(base, h.deps);
    expect(report.exitCode).toBe(1);
    expect(report.publish).toBe("failed");
  });

  it("refuses bad options before fetching anything", async () => {
    const h = harness({});
    await expect(runBackfill({ ...base, dates: ["2026-01-01"] }, h.deps)).rejects.toThrow(UsageError);
    expect(h.ingested).toEqual([]);
  });
});
