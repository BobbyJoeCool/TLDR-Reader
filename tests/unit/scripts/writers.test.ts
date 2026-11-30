import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { useTempArchive } from "./tempArchive";
import { writeYearManifest } from "../../../scripts/archive/writeYearManifest";
import { writeEdition } from "../../../scripts/archive/writeEdition";
import { writeDailyManifest } from "../../../scripts/archive/writeDailyManifest";

let archive: ReturnType<typeof useTempArchive>;
beforeEach(() => { archive = useTempArchive(); });
afterEach(() => archive.cleanup());

describe("writeYearManifest", () => {
  it("creates the year file on the first day of a year", () => {
    writeYearManifest("2027-01-04");
    expect(archive.read("manifest-2027.json")).toEqual({
      year: 2027,
      weeks: [{ weekStart: "2027-01-04", days: { monday: "2027-01-04" } }],
    });
  });

  it("files Jan 1 under its own year with the December Monday as weekStart", () => {
    writeYearManifest("2027-01-01");
    expect(archive.read("manifest-2027.json").weeks).toEqual([
      { weekStart: "2026-12-28", days: { friday: "2027-01-01" } },
    ]);
  });

  it("adds days to an existing week", () => {
    writeYearManifest("2026-11-23");
    writeYearManifest("2026-11-24");
    expect(archive.read("manifest-2026.json").weeks).toEqual([
      { weekStart: "2026-11-23", days: { monday: "2026-11-23", tuesday: "2026-11-24" } },
    ]);
  });

  it("keeps the newest week first when an older week is backfilled", () => {
    writeYearManifest("2026-11-27");
    writeYearManifest("2026-11-13"); // a whole week older than the newest
    writeYearManifest("2026-11-18"); // a week in between
    const starts = archive.read("manifest-2026.json").weeks.map((w: any) => w.weekStart);
    expect(starts).toEqual(["2026-11-23", "2026-11-16", "2026-11-09"]);
  });

  it("is idempotent", () => {
    writeYearManifest("2026-11-27");
    const once = archive.read("manifest-2026.json");
    writeYearManifest("2026-11-27");
    expect(archive.read("manifest-2026.json")).toEqual(once);
  });
});

describe("writeEdition and writeDailyManifest", () => {
  it("write into ARCHIVE_DIR under the date's own year", () => {
    const articles = [{ url: "https://e.com/a", title: "A", summary: "S" }];
    writeEdition(articles, { name: "TLDR", file: "tldr.json" }, "2027-01-01");
    writeDailyManifest("2027-01-01", [{ name: "TLDR", file: "tldr.json" }]);

    expect(archive.read("2027/2027-01-01/tldr.json")).toMatchObject({
      name: "TLDR", date: "2027-01-01", articleCount: 1, source: "TLDR", articles,
    });
    expect(archive.read("2027/2027-01-01/manifest.json")).toEqual({
      id: "2027-01-01", date: "2027-01-01", editions: [{ name: "TLDR", file: "tldr.json" }],
    });
  });
});
