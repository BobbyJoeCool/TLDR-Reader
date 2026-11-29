/**
 * Server entry point: `npm start` (production) or `npm run server:dev`.
 * Configuration is all environment variables; see config.ts and README.
 */
import { start } from "./start";
import { ConfigError } from "./config";

start().catch((e) => {
  console.error(e instanceof ConfigError ? `Config error: ${e.message}` : e);
  process.exit(1);
});
