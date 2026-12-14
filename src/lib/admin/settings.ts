/** Einstellungen und Seiten speichern (nur Admin). DB-gebunden ohne Request. */
import "server-only";
import { eq } from "drizzle-orm";
import { pages, settings, type PageSlug } from "@/db/schema";
import { SETTING_KEYS, crossCheckSettings, resolveSettings, serializeSetting, type SettingKey } from "@/db/settings-keys";
import type { DbOrTx } from "@/lib/dal-core";

export type SaveSettingsResult =
  | { ok: true; changed: SettingKey[] }
  | { ok: false; fieldErrors: Partial<Record<SettingKey, string>>; problems: string[] };

/**
 * Validiert alle übergebenen Schlüssel (unbekannte werden ignoriert), prüft die fachlichen
 * Abhängigkeiten gegen den Gesamtstand und speichert erst, wenn alles stimmt.
 */
export async function saveSettings(db: DbOrTx, input: Partial<Record<string, string>>): Promise<SaveSettingsResult> {
  const fieldErrors: Partial<Record<SettingKey, string>> = {};
  const values = new Map<SettingKey, string>();
  for (const key of SETTING_KEYS) {
    const raw = input[key];
    if (raw === undefined) continue;
    const res = serializeSetting(key, raw.trim());
    if (res.success) values.set(key, res.value);
    else fieldErrors[key] = res.error.issues[0]?.message ?? "Ungültiger Wert.";
  }
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors, problems: [] };

  const current = await db.select({ key: settings.key, value: settings.value }).from(settings);
  const merged = new Map(current.map((r) => [r.key, r.value]));
  for (const [k, v] of values) merged.set(k, v);
  const problems = crossCheckSettings(resolveSettings([...merged].map(([key, value]) => ({ key, value }))).settings);
  if (problems.length > 0) return { ok: false, fieldErrors: {}, problems };

  const changed: SettingKey[] = [];
  const now = new Date().toISOString();
  for (const [key, value] of values) {
    const before = current.find((r) => r.key === key)?.value;
    if (before === value) continue;
    await db
      .insert(settings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: now } });
    changed.push(key);
  }
  return { ok: true, changed };
}

/** Einen einzelnen Schlüssel setzen (z. B. Paarfoto). */
export async function setSetting(db: DbOrTx, key: SettingKey, raw: string): Promise<boolean> {
  const res = serializeSetting(key, raw);
  if (!res.success) return false;
  const now = new Date().toISOString();
  await db
    .insert(settings)
    .values({ key, value: res.value, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { value: res.value, updatedAt: now } });
  return true;
}

/** Seite speichern (legt fehlende feste Seiten an). */
export async function savePage(db: DbOrTx, slug: PageSlug, title: string, bodyMd: string): Promise<void> {
  const now = new Date().toISOString();
  await db
    .insert(pages)
    .values({ slug, title, bodyMd, updatedAt: now })
    .onConflictDoUpdate({ target: pages.slug, set: { title, bodyMd, updatedAt: now } });
}

export async function loadPageForEdit(db: DbOrTx, slug: PageSlug) {
  return (await db.select({ slug: pages.slug, title: pages.title, bodyMd: pages.bodyMd, updatedAt: pages.updatedAt }).from(pages).where(eq(pages.slug, slug)).get()) ?? null;
}
