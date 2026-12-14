import "server-only";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { databaseConfig } from "./config";

/**
 * Single database client for the whole app.
 * - Production / Preview (Vercel): Turso via TURSO_DATABASE_URL + TURSO_AUTH_TOKEN
 * - Local development & tests: SQLite file (default: file:local.db)
 */
const globalForDb = globalThis as unknown as {
  libsql?: ReturnType<typeof createClient>;
};

const client = globalForDb.libsql ?? createClient(databaseConfig());
if (process.env.NODE_ENV !== "production") globalForDb.libsql = client;

export const db = drizzle(client, { schema });
export type DB = typeof db;
