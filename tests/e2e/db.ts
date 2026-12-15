/**
 * Direkter Zugriff auf die E2E-Testdatenbank (nur Tests!): eigene Test-Haushalte anlegen,
 * Zeiten/Einstellungen manipulieren (abgelaufene Sitzung, Frist), Ergebnisse prüfen.
 * Gleiche Datei wie der Server (playwright.config.ts: `E2E_DB`, Standard e2e.db).
 */
import { createClient, type Client, type InValue } from "@libsql/client";
import { existsSync } from "node:fs";
import { generateGuestCode, hashGuestCode } from "../../src/lib/auth/codes";
import { hashSessionToken } from "../../src/lib/auth/tokens";

// Codes werden mit CODE_PEPPER gehasht – dieselben Testwerte wie der Server (.env.local bzw. CI-Env).
if (!process.env.CODE_PEPPER && existsSync(".env.local")) process.loadEnvFile(".env.local");

let client: Client | null = null;
function sqlite(): Client {
  // Busy-Timeout: der Server (anderer Prozess) kann kurz schreiben.
  client ??= createClient({ url: `file:${process.env.E2E_DB ?? "e2e.db"}`, timeout: 5_000 });
  return client;
}

export async function query<T = Record<string, unknown>>(sql: string, args: InValue[] = []): Promise<T[]> {
  const rs = await sqlite().execute({ sql, args });
  return rs.rows as unknown as T[];
}

export async function run(sql: string, args: InValue[] = []): Promise<void> {
  await sqlite().execute({ sql, args });
}

export async function eventId(title: string): Promise<number> {
  const [row] = await query<{ id: number }>("select id from events where title = ?", [title]);
  if (!row) throw new Error(`Programmpunkt fehlt: ${title}`);
  return Number(row.id);
}

export type TestHousehold = { id: number; code: string; guestIds: number[] };

/** Legt einen frischen Haushalt (eigener Code) an – unabhängig von den Seed-Haushalten. */
export async function createTestHousehold(opts: {
  name: string;
  guests: string[];
  events: string[];
  maxCompanions?: number;
  childrenAllowed?: boolean;
  canPost?: boolean;
  canUpload?: boolean;
}): Promise<TestHousehold> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateGuestCode();
    try {
      const [h] = await query<{ id: number }>(
        `insert into households (display_name, code_hash, code_hint, can_post, can_upload, max_companions, children_allowed)
         values (?, ?, ?, ?, ?, ?, ?) returning id`,
        [opts.name, hashGuestCode(code), code.slice(-2), opts.canPost ? 1 : 0, opts.canUpload ? 1 : 0, opts.maxCompanions ?? 0, opts.childrenAllowed ? 1 : 0],
      );
      const id = Number(h.id);
      for (const title of opts.events) await run("insert into household_events (household_id, event_id) values (?, ?)", [id, await eventId(title)]);
      const guestIds: number[] = [];
      for (const [i, first] of opts.guests.entries()) {
        const [g] = await query<{ id: number }>(
          "insert into guests (household_id, first_name, last_name, sort_order) values (?, ?, ?, ?) returning id",
          [id, first, "Stresstest", i],
        );
        guestIds.push(Number(g.id));
      }
      return { id, code, guestIds };
    } catch (error) {
      if (!/UNIQUE/i.test(String(error))) throw error;
    }
  }
  throw new Error("kein freier Code");
}

export async function deleteHousehold(id: number): Promise<void> {
  await run("delete from households where id = ?", [id]);
}

/** Sitzung zum Cookie-Wert finden (für Manipulationen wie „abgelaufen“). */
export async function expireSession(cookieValue: string): Promise<void> {
  await run("update sessions set expires_at = ? where id = ?", ["2000-01-01T00:00:00.000Z", hashSessionToken(cookieValue)]);
}

export async function getSetting(key: string): Promise<string | null> {
  const [row] = await query<{ value: string }>("select value from settings where key = ?", [key]);
  return row ? String(row.value) : null;
}

export async function setSetting(key: string, value: string | null): Promise<void> {
  if (value === null) await run("delete from settings where key = ?", [key]);
  else await run("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value", [key, value]);
}

export const unique = (label: string) => `${label} ${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
