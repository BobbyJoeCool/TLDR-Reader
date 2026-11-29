#!/usr/bin/env npx tsx
/**
 * exportCosmos.ts (one-time)
 *
 *   COSMOS_CONNECTION_STRING='...' npx tsx scripts/migrate/exportCosmos.ts > cosmos-export.json
 *
 * Writes every user document from the `userState` container to stdout as
 * JSON, and a per-user summary (id, flag and save counts) to stderr so it
 * shows in the terminal without ending up in the file. A read-only key is
 * enough. The file holds reading lists: delete it after the import.
 */

import { CosmosClient } from "@azure/cosmos";
import { exportUserState, summarize } from "./cosmosData";

async function main() {
  const conn = process.env.COSMOS_CONNECTION_STRING;
  if (!conn) throw new Error("Set COSMOS_CONNECTION_STRING (Azure Portal → Cosmos account → Keys)");
  const client = new CosmosClient(conn);
  const container = client
    .database(process.env.COSMOS_DATABASE_NAME || "tldr-reader")
    .container(process.env.COSMOS_USERSTATE_CONTAINER || "userState");

  const docs = await exportUserState(container as any);
  process.stdout.write(JSON.stringify(docs, null, 2) + "\n");
  process.stderr.write(`\nExported ${docs.length} user document(s):\n${summarize(docs)}\n`);
}

main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
