import { describe, it, expect, afterEach } from "vitest";
import * as path from "path";
import { getArchiveRoot, todayInChicago, ARCHIVE_START } from "../../../scripts/config/archive";

describe("getArchiveRoot", () => {
  const previous = process.env.ARCHIVE_DIR;
  afterEach(() => {
    if (previous === undefined) delete process.env.ARCHIVE_DIR;
    else process.env.ARCHIVE_DIR = previous;
  });

  it("defaults to public/data/archive in the repo", () => {
    delete process.env.ARCHIVE_DIR;
    expect(getArchiveRoot()).toBe(path.resolve(__dirname, "../../../public/data/archive"));
  });

  it("follows ARCHIVE_DIR, read at call time", () => {
    process.env.ARCHIVE_DIR = "/data/archive";
    expect(getArchiveRoot()).toBe("/data/archive");
  });
});

describe("todayInChicago", () => {
  it("is still the previous day at 11 PM Central, even though UTC has rolled over", () => {
    // 2026-12-01 05:00 UTC = Nov 30, 11 PM Central (CST, UTC-6)
    expect(todayInChicago(new Date("2026-12-01T05:00:00Z"))).toBe("2026-11-30");
  });

  it("rolls over at midnight Central", () => {
    expect(todayInChicago(new Date("2026-12-01T06:00:00Z"))).toBe("2026-12-01");
  });

  it("handles daylight saving time (UTC-5 in summer)", () => {
    expect(todayInChicago(new Date("2026-07-01T04:59:00Z"))).toBe("2026-06-30");
  });
});

it("archive start is the first archived day", () => {
  expect(ARCHIVE_START).toBe("2026-06-10");
});
