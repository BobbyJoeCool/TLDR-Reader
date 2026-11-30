import { describe, it, expect } from "vitest";
import { manifestYears, mergeManifests, dayPath, FIRST_ARCHIVE_YEAR } from "../../../src/lib/archiveManifest";

describe("manifestYears", () => {
  it("returns only the first archive year during that year", () => {
    expect(manifestYears(new Date(2026, 11, 31))).toEqual([2026]);
  });

  it("includes every year back to the start, newest first", () => {
    expect(manifestYears(new Date(2028, 0, 1))).toEqual([2028, 2027, 2026]);
  });

  it("never goes below the first archive year", () => {
    expect(manifestYears(new Date(2025, 5, 1))).toEqual([]);
    expect(FIRST_ARCHIVE_YEAR).toBe(2026);
  });
});

describe("mergeManifests", () => {
  const y2026 = {
    year: 2026,
    weeks: [
      { weekStart: "2026-12-28", days: { monday: "2026-12-28", thursday: "2026-12-31" } },
      { weekStart: "2026-12-21", days: { monday: "2026-12-21" } },
    ],
  };
  const y2027 = {
    year: 2027,
    weeks: [
      { weekStart: "2027-01-04", days: { monday: "2027-01-04" } },
      { weekStart: "2026-12-28", days: { friday: "2027-01-01" } },
    ],
  };

  it("joins a week split across New Year into one entry", () => {
    const { weeks } = mergeManifests([y2027, y2026]);
    const split = weeks.find((w) => w.weekStart === "2026-12-28");
    expect(split.days).toEqual({ monday: "2026-12-28", thursday: "2026-12-31", friday: "2027-01-01" });
    expect(weeks.filter((w) => w.weekStart === "2026-12-28")).toHaveLength(1);
  });

  it("sorts newest week first regardless of input order", () => {
    const { weeks } = mergeManifests([y2026, y2027]);
    expect(weeks.map((w) => w.weekStart)).toEqual(["2027-01-04", "2026-12-28", "2026-12-21"]);
  });

  it("skips years that have no manifest yet", () => {
    const { weeks } = mergeManifests([null, y2026]);
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-12-28", "2026-12-21"]);
  });

  it("returns null when no manifest loaded at all", () => {
    expect(mergeManifests([null, null])).toBeNull();
    expect(mergeManifests([])).toBeNull();
  });

  it("treats a manifest without weeks as empty", () => {
    expect(mergeManifests([{ year: 2027 }])).toEqual({ weeks: [] });
  });
});

describe("dayPath", () => {
  it("takes the folder year from the date, not the current year", () => {
    expect(dayPath("2027-01-04")).toBe("/data/archive/2027/2027-01-04");
    expect(dayPath("2026-12-31")).toBe("/data/archive/2026/2026-12-31");
  });
});
