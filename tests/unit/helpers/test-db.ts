/**
 * Temporäre SQLite-Datei mit allen Migrationen – für Unit-Tests gegen das echte Schema.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gateLocalClient } from "@/db/local-gate";
import * as schema from "@/db/schema";

export async function createTestDb() {
  const dir = mkdtempSync(path.join(tmpdir(), "wedding-test-"));
  const url = `file:${path.join(dir, "test.db")}`;
  // Wie src/db/client.ts: lokale Datei → Schreibzugriffe serialisieren.
  const client = gateLocalClient(createClient({ url }), url);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, "../../../drizzle") });
  return {
    db,
    client,
    cleanup() {
      client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>["db"];
