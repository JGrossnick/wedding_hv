/** Resolves database connection settings from the environment (no "server-only" so scripts can use it). */
export function databaseConfig(): { url: string; authToken?: string } {
  const url = process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL || "file:local.db";
  const authToken = process.env.TURSO_AUTH_TOKEN || undefined;
  return { url, authToken };
}
