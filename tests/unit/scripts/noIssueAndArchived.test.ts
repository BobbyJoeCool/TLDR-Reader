import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { useTempArchive } from "./tempArchive";
import { readNoIssueDates, addNoIssueDate, removeNoIssueDate } from "../../../scripts/archive/noIssueList";
import { readArchivedDates } from "../../../scripts/archive/archivedDates";

let archive: ReturnType<typeof useTempArchive>;
beforeEach(() => { archive = useTempArchive(); });
afterEach(() => archive.cleanup());

describe("no-issue list", () => {
  it("is empty when no file exists", () => {
    expect(readNoIssueDates().size).toBe(0);
  });

  it("records dates per year, sorted and without duplicates", () => {
    addNoIssueDate("2026-12-25");
    addNoIssueDate("2026-11-26");
    addNoIssueDate("2026-12-25");
    addNoIssueDate("2027-01-01");
    expect(archive.read("no-issue-2026.json")).toEqual({ year: 2026, dates: ["2026-11-26", "2026-12-25"] });
    expect(archive.read("no-issue-2027.json")).toEqual({ year: 2027, dates: ["2027-01-01"] });
    expect([...readNoIssueDates()].sort()).toEqual(["2026-11-26", "2026-12-25", "2027-01-01"]);
  });

  it("removes a date, and ignores removing one that isn't there", () => {
    addNoIssueDate("2026-12-25");
    removeNoIssueDate("2026-12-25");
    removeNoIssueDate("2026-07-03");
    expect(readNoIssueDates().size).toBe(0);
    expect(archive.exists("no-issue-2026.json")).toBe(true);
    expect(archive.exists("no-issue-2026.json") && archive.read("no-issue-2026.json").dates).toEqual([]);
  });

  it("treats a corrupt file as empty", () => {
    archive.write("no-issue-2026.json", "not json");
    expect(readNoIssueDates().size).toBe(0);
  });
});

describe("readArchivedDates", () => {
  it("returns every date in every year manifest", () => {
    archive.write("manifest-2026.json", { year: 2026, weeks: [{ weekStart: "2026-12-28", days: { monday: "2026-12-28" } }] });
    archive.write("manifest-2027.json", { year: 2027, weeks: [{ weekStart: "2026-12-28", days: { friday: "2027-01-01", tuesday: null } }] });
    expect([...readArchivedDates()].sort()).toEqual(["2026-12-28", "2027-01-01"]);
  });

  it("ignores a day folder that never reached the manifest", () => {
    archive.write("2026/2026-11-23/tldr.json", { articles: [] });
    expect(readArchivedDates().has("2026-11-23")).toBe(false);
  });

  it("returns nothing for a missing archive folder", () => {
    process.env.ARCHIVE_DIR = archive.dir + "/does-not-exist";
    expect(readArchivedDates().size).toBe(0);
  });
});
