/**
 * usersCommand.ts
 *
 * Logic behind `npm run users -- <command>`, kept separate from the CLI
 * wrapper so it can be tested against PGlite.
 *
 *   list                 everyone, with role, status and last sign-in
 *   invite <email>       add someone (they also need adding to the Access group)
 *   disable <email>      turn someone off (instant 403 in the app)
 *   enable <email>       turn them back on
 */

import type { Db } from "./db";
import { listUsers, inviteUser, disableUser, enableUser, UserError, type User } from "./users";

export const USERS_USAGE = `Usage: npm run users -- <command>

  list              show every user
  invite <email>    invite someone (also add them to the Cloudflare Access group)
  disable <email>   turn off someone's access to the app
  enable <email>    turn it back on`;

const fmtDate = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 16).replace("T", " ") : "never");

function table(users: User[]): string {
  if (users.length === 0) return "No users yet.";
  const rows = users.map((u) => [u.email, u.role, u.status, fmtDate(u.lastSeenAt)]);
  const head = ["EMAIL", "ROLE", "STATUS", "LAST SEEN (UTC)"];
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((c, i) => c.padEnd(widths[i])).join("  ").trimEnd();
  return [line(head), ...rows.map(line)].join("\n");
}

/** Runs one command. Returns the process exit code (0 ok, 1 error, 64 usage). */
export async function runUsersCommand(db: Db, argv: string[], out: (s: string) => void): Promise<number> {
  const [cmd, email, ...rest] = argv;
  const needsEmail = cmd === "invite" || cmd === "disable" || cmd === "enable";
  if (!cmd || cmd === "-h" || cmd === "--help" || (cmd !== "list" && !needsEmail) || (needsEmail && !email) || rest.length) {
    out(USERS_USAGE);
    return cmd === "-h" || cmd === "--help" ? 0 : 64;
  }

  try {
    if (cmd === "list") out(table(await listUsers(db)));
    if (cmd === "invite") {
      const u = await inviteUser(db, email);
      out(`${u.email} is ${u.status}. Make sure they're in the "TLDR Reader users" Access group, then send them the link.`);
    }
    if (cmd === "disable") out(`${(await disableUser(db, email)).email} is now disabled.`);
    if (cmd === "enable") out(`${(await enableUser(db, email)).email} is now active.`);
    return 0;
  } catch (e) {
    if (e instanceof UserError) { out(e.message); return 1; }
    throw e;
  }
}
