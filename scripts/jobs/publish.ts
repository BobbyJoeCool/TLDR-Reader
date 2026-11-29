/**
 * publish.ts
 *
 * Commits and pushes the archive after a run, or skips that entirely.
 *
 * `INGEST_PUBLISH` picks the mode:
 *   - `git` (default): stage the archive folder, commit, push. This is how the
 *     GitHub Actions job and local runs on Janeway publish to the Azure site.
 *   - `none`: do nothing. On Voyager the app reads the archive folder directly,
 *     so there's nothing to publish.
 */

import { execSync } from "child_process";
import * as path from "path";
import { getArchiveRoot } from "../config/archive";

export type PublishMode = "git" | "none";
export type PublishOutcome = "pushed" | "unchanged" | "skipped";

/** Reads `INGEST_PUBLISH`; anything other than `none` means git. */
export function publishMode(env: NodeJS.ProcessEnv = process.env): PublishMode {
  return env.INGEST_PUBLISH === "none" ? "none" : "git";
}

export interface PublishDeps {
  mode?: PublishMode;
  /** Runs a shell command; throws on non-zero exit. Tests pass a recorder. */
  exec?: (cmd: string, opts: { cwd: string; stdio?: "inherit" }) => unknown;
  repoRoot?: string;
}

/**
 * Publishes the archive with one commit.
 *
 * @param message - Commit message.
 * @returns "skipped" in `none` mode; "unchanged" when nothing was staged (a
 *          re-run that rewrote identical files); "pushed" after commit + push.
 * @throws if any git command fails.
 */
export function publish(message: string, deps: PublishDeps = {}): PublishOutcome {
  const mode = deps.mode ?? publishMode();
  if (mode === "none") return "skipped";

  const exec = deps.exec ?? ((cmd, opts) => execSync(cmd, opts));
  const cwd = deps.repoRoot ?? path.resolve(__dirname, "../..");
  // Stage only the archive folder, never unrelated working-tree changes.
  const archive = JSON.stringify(path.relative(cwd, getArchiveRoot()) || ".");

  exec(`git add ${archive}`, { cwd, stdio: "inherit" });

  // `git diff --cached --quiet` exits 0 when nothing is staged.
  try {
    exec(`git diff --cached --quiet -- ${archive}`, { cwd });
    return "unchanged";
  } catch {
    // Non-zero exit: staged changes exist.
  }

  exec(`git commit -m ${JSON.stringify(message)}`, { cwd, stdio: "inherit" });
  exec("git push", { cwd, stdio: "inherit" });
  return "pushed";
}
