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
 *
 * In git mode the archive is only ever committed on `main`, the branch the site
 * is built from. Running from any other branch would push the archive to that
 * branch instead (#18), so assertCanPublish() refuses it.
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

/** The only branch archive commits may go to. */
export const PUBLISH_BRANCH = "main";

function resolve(deps: PublishDeps) {
  return {
    mode: deps.mode ?? publishMode(),
    exec: deps.exec ?? ((cmd: string, opts: { cwd: string; stdio?: "inherit" }) => execSync(cmd, opts)),
    cwd: deps.repoRoot ?? path.resolve(__dirname, "../.."),
  };
}

/**
 * Throws unless publishing can work: in git mode the checked-out branch must
 * be `main`. Never touches git in `none` mode. Callers run this before
 * fetching anything, so a wrong-branch run writes nothing.
 */
export function assertCanPublish(deps: PublishDeps = {}): void {
  const { mode, exec, cwd } = resolve(deps);
  if (mode === "none") return;
  const branch = String(exec("git rev-parse --abbrev-ref HEAD", { cwd }) ?? "").trim();
  if (branch !== PUBLISH_BRANCH) {
    const where = branch === "HEAD" ? "a detached HEAD" : `branch "${branch}"`;
    throw new Error(
      `Refusing to publish from ${where}: archive commits only go to ${PUBLISH_BRANCH}, which the site is built from. ` +
      `Run \`git switch ${PUBLISH_BRANCH} && git pull\` and try again (or set INGEST_PUBLISH=none to write files without git).`
    );
  }
}

/**
 * Publishes the archive with one commit.
 *
 * @param message - Commit message.
 * @returns "skipped" in `none` mode; "unchanged" when nothing was staged (a
 *          re-run that rewrote identical files); "pushed" after commit + push.
 * @throws if the branch isn't main (see assertCanPublish) or any git command fails.
 */
export function publish(message: string, deps: PublishDeps = {}): PublishOutcome {
  const { mode, exec, cwd } = resolve(deps);
  if (mode === "none") return "skipped";

  assertCanPublish({ mode, exec, repoRoot: cwd });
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
