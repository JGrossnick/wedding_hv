/**
 * CSV-Export für Excel/LibreOffice (deutsches Gebietsschema):
 * - Trennzeichen Semikolon, Zeilenende CRLF (RFC 4180)
 * - UTF-8 mit BOM, damit Excel Umlaute korrekt erkennt
 * - Felder mit `;`, `"`, CR/LF oder Rand-Leerzeichen werden in `"` gesetzt, `"` verdoppelt
 * - Schutz vor Formel-Injektion: Text, der mit = + - @ Tab oder CR beginnt, bekommt ein
 *   führendes `'` (Excel würde ihn sonst als Formel ausführen; Namen/Allergien sind Gast-Eingaben)
 */
import type { AnonymousCatering, CateringPerson } from "./catering";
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

export const DIET_LABELS: Record<string, string> = {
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
    "Einwilligung Allergien",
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
    r.allergyConsent,
    ...r.statuses,
    r.message,
  ]);
  return toCsv(header, rows);
}

/** Lädt die Gästeliste und liefert sie als CSV-Text (für den Route Handler /admin/export). */
export async function exportGuestListCsv(db: Database): Promise<string> {
  return guestListToCsv(await getGuestList(db));
}

/** Kalenderdatum „JJJJ-MM-TT“ in der angegebenen Zeitzone (für Dateinamen). */
export function localDateStamp(now: Date = new Date(), timeZone = "Europe/Berlin"): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(now);
}

/** Dateiname mit Datum, z. B. „gaesteliste-2027-05-01.csv“. */
export function guestListFilename(now: Date = new Date(), timeZone = "Europe/Berlin"): string {
  return `gaesteliste-${localDateStamp(now, timeZone)}.csv`;
}

/** Catering mit Namen: eine Zeile je zugesagter Person und Programmpunkt. */
export function cateringNamedToCsv(persons: readonly CateringPerson[]): string {
  return toCsv(
    ["Programmpunkt", "Haushalt", "Vorname", "Nachname", "Kind", "Essen", "Allergien/Unverträglichkeiten"],
    persons.map((p) => [
      p.eventTitle,
      p.householdName,
      p.firstName,
      p.lastName,
      p.isChild,
      DIET_LABELS[p.diet] ?? p.diet,
      p.allergies,
    ]),
  );
}

/**
 * Catering anonym: je Programmpunkt Anzahl Personen, je Essenswunsch und je (gruppierter)
 * Allergie-Angabe – Erwachsene/Kinder getrennt, ohne Namen (Datensparsamkeit, D8).
 */
export function cateringAnonymousToCsv(summary: readonly AnonymousCatering[]): string {
  const rows: CsvCell[][] = [];
  for (const e of summary) {
    rows.push([e.eventTitle, "Personen", "Zugesagt gesamt", e.persons.adults, e.persons.children, e.persons.total]);
    for (const [diet, c] of Object.entries(e.byDiet)) {
      if (c.total === 0) continue;
      rows.push([e.eventTitle, "Essen", DIET_LABELS[diet] ?? diet, c.adults, c.children, c.total]);
    }
    rows.push([
      e.eventTitle,
      "Allergien",
      "Personen mit Allergie-Angabe",
      e.personsWithAllergies.adults,
      e.personsWithAllergies.children,
      e.personsWithAllergies.total,
    ]);
    for (const a of e.allergies) {
      rows.push([e.eventTitle, "Allergie", a.label, a.adults, a.children, a.total]);
    }
  }
  return toCsv(["Programmpunkt", "Kategorie", "Angabe", "Erwachsene", "Kinder", "Gesamt"], rows);
}
