/**
 * Database schema (Drizzle ORM, SQLite/libSQL).
 * Owned by the Data Scientist role — see docs/PLAN.md § Datenmodell.
 * Every change requires a new migration: `npm run db:generate`.
 */
import { sql } from "drizzle-orm";
import { sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Key/value settings (wedding names, date, RSVP deadline, ...). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull().default(sql`(CURRENT_TIMESTAMP)`),
});
