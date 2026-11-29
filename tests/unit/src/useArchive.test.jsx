// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import * as fs from "fs";
import * as path from "path";
import { useArchive } from "../../../src/hooks/useArchive";

const FIXTURES = path.resolve(__dirname, "../../fixtures/archive");

/** fetch stand-in that serves tests/fixtures/archive and 404s everything else. */
function fixtureFetch(url) {
  const rel = url.replace(/^\/data\/archive\//, "");
  const file = path.join(FIXTURES, rel);
  if (!fs.existsSync(file)) return Promise.resolve({ ok: false, status: 404, json: async () => ({}) });
  const body = JSON.parse(fs.readFileSync(file, "utf8"));
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

describe("useArchive", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("in January, uses the new year's week as This Week and the split week as Last Week", async () => {
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    vi.stubGlobal("fetch", vi.fn(fixtureFetch));
    const { result } = renderHook(() => useArchive());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.thisWeekDays.map((d) => d.date)).toEqual(["2027-01-04", "2027-01-05"]);
    expect(result.current.lastWeekDays.map((d) => d.date).sort()).toEqual([
      "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01",
    ]);
    expect(result.current.availableDates.has("2026-12-21")).toBe(true);
    expect(fetch).toHaveBeenCalledWith("/data/archive/manifest-2027.json");
    expect(fetch).toHaveBeenCalledWith("/data/archive/manifest-2026.json");
  });

  it("loads a day from the folder for that day's own year", async () => {
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    vi.stubGlobal("fetch", vi.fn(fixtureFetch));
    const { result } = renderHook(() => useArchive());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.loadDay("2026-12-31"));
    await waitFor(() => expect(result.current.getDay("2026-12-31")).toHaveLength(2));
    expect(fetch).toHaveBeenCalledWith("/data/archive/2026/2026-12-31/manifest.json");

    act(() => result.current.loadDay("2027-01-01"));
    await waitFor(() => expect(result.current.getDay("2027-01-01")).toHaveLength(2));
    expect(fetch).toHaveBeenCalledWith("/data/archive/2027/2027-01-01/manifest.json");
  });

  it("works when the current year's manifest doesn't exist yet", async () => {
    vi.setSystemTime(new Date(2027, 0, 1, 6)); // before the first 2027 ingest
    vi.stubGlobal("fetch", vi.fn((url) =>
      url.endsWith("manifest-2027.json") ? Promise.resolve({ ok: false, status: 404 }) : fixtureFetch(url)
    ));
    const { result } = renderHook(() => useArchive());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBeNull();
    expect(result.current.thisWeekDays.map((d) => d.date)).toContain("2026-12-31");
  });

  it("reports an error when no manifest can be loaded", async () => {
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    const { result } = renderHook(() => useArchive());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe("Failed to load archive manifest");
    expect(result.current.thisWeekDays).toEqual([]);
  });

  it("marks a day empty when its files are missing", async () => {
    vi.setSystemTime(new Date(2027, 0, 5, 12));
    vi.stubGlobal("fetch", vi.fn(fixtureFetch));
    const { result } = renderHook(() => useArchive());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.loadDay("2027-01-06"));
    await waitFor(() => expect(result.current.isDayLoading("2027-01-06")).toBe(false));
    expect(result.current.getDay("2027-01-06")).toEqual([]);
  });
});
