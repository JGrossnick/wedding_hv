/**
 * CSV-Export für Excel/LibreOffice (deutsches Gebietsschema):
 * - Trennzeichen Semikolon, Zeilenende CRLF (RFC 4180)
 * - UTF-8 mit BOM, damit Excel Umlaute korrekt erkennt
 * - Felder mit `;`, `"`, CR/LF oder Rand-Leerzeichen werden in `"` gesetzt, `"` verdoppelt
 * - Schutz vor Formel-Injektion: Text, der mit = + - @ Tab oder CR beginnt, bekommt ein
 *   führendes `'` (Excel würde ihn sonst als Formel ausführen; Namen/Allergien sind Gast-Eingaben)
 */
import { type Database, type GuestList, getGuestList } from "./queries";

export const CSV_BOM = "﻿";
export const CSV_SEPARATOR = ";";
export const CSV_EOL = "\r\n";

export type CsvCell = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "ja" : "nein";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let s = value;
  if (FORMULA_START.test(s)) s = `'${s}`;
  if (/[;"\r\n]/.test(s) || s !== s.trim()) {
    s = `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

/** Baut eine komplette CSV-Datei (inkl. BOM) aus Kopfzeile und Datenzeilen. */
export function toCsv(header: readonly CsvCell[], rows: readonly (readonly CsvCell[])[]): string {
  const lines = [header, ...rows].map((r) => r.map(escapeCsvCell).join(CSV_SEPARATOR));
  return CSV_BOM + lines.join(CSV_EOL) + CSV_EOL;
}

const DIET_LABELS: Record<string, string> = {
  standard: "Standard",
  vegetarisch: "Vegetarisch",
  vegan: "Vegan",
  pescetarisch: "Pescetarisch",
  kinder: "Kindermenü",
};

/** Gästeliste mit einer Spalte je Programmpunkt (Status) → CSV-Text. */
export function guestListToCsv(list: GuestList): string {
  const header: CsvCell[] = [
    "Haushalt",
    "Vorname",
    "Nachname",
    "Kind",
    "Begleitung",
    "Essen",
    "Allergien/Unverträglichkeiten",
    ...list.events.map((e) => e.title),
    "Nachricht des Haushalts",
  ];
  const rows = list.rows.map((r) => [
    r.householdName,
    r.firstName,
    r.lastName,
    r.isChild,
    r.isCompanion,
    DIET_LABELS[r.diet] ?? r.diet,
    r.allergies,
    ...r.statuses,
    r.message,
  ]);
  return toCsv(header, rows);
}

/** Lädt die Gästeliste und liefert sie als CSV-Text (für den Route Handler /admin/export). */
export async function exportGuestListCsv(db: Database): Promise<string> {
  return guestListToCsv(await getGuestList(db));
}

/** Dateiname mit Datum, z. B. „gaesteliste-2027-05-01.csv“. */
export function guestListFilename(now: Date = new Date()): string {
  return `gaesteliste-${now.toISOString().slice(0, 10)}.csv`;
}
