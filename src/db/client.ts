import "server-only";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { databaseConfig } from "./config";
import { gateLocalClient } from "./local-gate";

/**
 * Single database client for the whole app.
 * - Production / Preview (Vercel): Turso via TURSO_DATABASE_URL + TURSO_AUTH_TOKEN
 * - Local development & tests: SQLite file (default: file:local.db)
 */
const globalForDb = globalThis as unknown as {
  libsql?: ReturnType<typeof createClient>;
};

const config = databaseConfig();
// Lokale SQLite-Datei: Schreibzugriffe serialisieren (SQLITE_BUSY bei parallelen Requests, src/db/local-gate.ts).
const client = globalForDb.libsql ?? gateLocalClient(createClient(config), config.url);
if (process.env.NODE_ENV !== "production") globalForDb.libsql = client;

/*
 * Foreign Keys: libSQL (lokal wie Turso) setzt `PRAGMA foreign_keys` standardmäßig auf ON –
 * im Gegensatz zu klassischem SQLite. Ein explizites PRAGMA ist daher nicht nötig
 * (und bei Turso-HTTP pro Verbindung auch nicht zuverlässig setzbar).
 * Abgesichert durch tests/unit/db-schema.test.ts („erzwingt Foreign Keys“).
 */
export const db = drizzle(client, { schema });
export type DB = typeof db;
