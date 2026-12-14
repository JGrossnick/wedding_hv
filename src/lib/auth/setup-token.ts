/**
 * Setup-Token für die Erst-Einrichtung (`ADMIN_SETUP_TOKEN`, SECURITY.md §4.4).
 * Fehlt die Variable (oder ist sie in Production kürzer als 32 Zeichen), ist /admin/setup gesperrt.
 * Nach der Einrichtung die Variable in Vercel löschen.
 */
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export function readSetupToken(): string | null {
  const value = process.env.ADMIN_SETUP_TOKEN?.trim();
  if (!value) return null;
  if (process.env.NODE_ENV === "production" && value.length < 32) return null;
  return value;
}

/** Zeitkonstanter Vergleich über SHA-256 beider Werte (gleiche Länge, kein Längen-Leak). */
export function setupTokenMatches(input: string, expected: string): boolean {
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}
