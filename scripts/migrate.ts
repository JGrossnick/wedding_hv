/**
 * Applies pending migrations from ./drizzle.
 * Runs automatically before `next build` (so every Vercel deployment migrates Turso first)
 * and can be run manually with `npm run db:migrate`.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { existsSync } from "node:fs";
import { databaseConfig } from "../src/db/config";

async function main() {
  if (!existsSync("./drizzle/meta/_journal.json")) {
    console.log("[migrate] no migrations yet – skipping");
    return;
  }
  const config = databaseConfig();
  const target = config.url.startsWith("file:") ? config.url : "remote Turso database";
  console.log(`[migrate] applying migrations to ${target}`);
  const client = createClient(config);
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  client.close();
  console.log("[migrate] done");
}

main().catch((err) => {
  console.error("[migrate] failed", err);
  process.exit(1);
});
