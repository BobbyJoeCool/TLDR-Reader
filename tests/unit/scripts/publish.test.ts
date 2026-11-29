import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { publish, publishMode } from "../../../scripts/jobs/publish";

const previous = process.env.ARCHIVE_DIR;
beforeEach(() => { process.env.ARCHIVE_DIR = "/repo/public/data/archive"; });
afterEach(() => {
  if (previous === undefined) delete process.env.ARCHIVE_DIR;
  else process.env.ARCHIVE_DIR = previous;
});

/** Records commands; `git diff --cached --quiet` "fails" (= changes staged) unless told otherwise. */
function recorder({ staged = true, failOn }: { staged?: boolean; failOn?: string } = {}) {
  const calls: string[] = [];
  const exec = (cmd: string) => {
    calls.push(cmd);
    if (failOn && cmd.startsWith(failOn)) throw new Error(`${failOn} failed`);
    if (cmd.startsWith("git diff --cached --quiet") && staged) throw new Error("exit 1");
  };
  return { calls, exec };
}

describe("publishMode", () => {
  it("defaults to git", () => expect(publishMode({})).toBe("git"));
  it("is none only for INGEST_PUBLISH=none", () => {
    expect(publishMode({ INGEST_PUBLISH: "none" })).toBe("none");
    expect(publishMode({ INGEST_PUBLISH: "nope" })).toBe("git");
  });
});

describe("publish", () => {
  it("makes no git calls at all in none mode", () => {
    const r = recorder();
    expect(publish("msg", { mode: "none", exec: r.exec, repoRoot: "/repo" })).toBe("skipped");
    expect(r.calls).toEqual([]);
  });

  it("stages only the archive, commits once, and pushes", () => {
    const r = recorder();
    expect(publish("chore: x", { mode: "git", exec: r.exec, repoRoot: "/repo" })).toBe("pushed");
    expect(r.calls).toEqual([
      'git add "public/data/archive"',
      'git diff --cached --quiet -- "public/data/archive"',
      'git commit -m "chore: x"',
      "git push",
    ]);
  });

  it("doesn't commit when nothing changed", () => {
    const r = recorder({ staged: false });
    expect(publish("chore: x", { mode: "git", exec: r.exec, repoRoot: "/repo" })).toBe("unchanged");
    expect(r.calls.some((c) => c.startsWith("git commit"))).toBe(false);
  });

  it("throws when the push fails", () => {
    const r = recorder({ failOn: "git push" });
    expect(() => publish("chore: x", { mode: "git", exec: r.exec, repoRoot: "/repo" })).toThrow("git push failed");
  });
});
