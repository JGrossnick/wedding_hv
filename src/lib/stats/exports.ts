/**
 * Verzeichnis aller Admin-Exporte (`GET /api/admin/export/[art]`, Seite `/admin/export`).
 * Eine Quelle für Dateiname, Beschreibung, Inhaltstyp und Erzeugung.
 */
import { buildBackup } from "./backup";
import { getAnonymousCatering, getCateringPersons } from "./catering";
import { cateringAnonymousToCsv, cateringNamedToCsv, exportGuestListCsv, localDateStamp } from "./csv";
import type { Database } from "./queries";

export const EXPORT_KINDS = ["gaesteliste.csv", "catering-namentlich.csv", "catering-anonym.csv", "backup.json"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export function isExportKind(value: string): value is ExportKind {
  return (EXPORT_KINDS as readonly string[]).includes(value);
}

export interface ExportDefinition {
  title: string;
  /** Ein Satz für die Export-Seite. */
  description: string;
  /** Enthält Namen bzw. Gesundheitsdaten → Hinweis auf vorsichtigen Umgang. */
  personal: boolean;
  contentType: string;
  build(db: Database, now: Date): Promise<string>;
}

const CSV = "text/csv; charset=utf-8";

export const EXPORTS: Record<ExportKind, ExportDefinition> = {
  "gaesteliste.csv": {
    title: "Gästeliste",
    description:
      "Alle Personen mit Haushalt, Zusage je Programmpunkt, Essenswunsch, Allergien (nur mit Einwilligung) und der Nachricht des Haushalts.",
    personal: true,
    contentType: CSV,
    build: (db) => exportGuestListCsv(db),
  },
  "catering-namentlich.csv": {
    title: "Catering mit Namen",
    description:
      "Je Programmpunkt alle zugesagten Personen mit Essenswunsch, Allergien (nur mit Einwilligung) und Kind ja/nein – für die Zuordnung am Platz.",
    personal: true,
    contentType: CSV,
    build: async (db) => cateringNamedToCsv(await getCateringPersons(db)),
  },
  "catering-anonym.csv": {
    title: "Catering anonym",
    description:
      "Je Programmpunkt nur Anzahlen: Personen, Essenswünsche und gruppierte Allergie-Angaben, getrennt nach Erwachsenen und Kindern – ohne Namen, ideal zum Weitergeben.",
    personal: false,
    contentType: CSV,
    build: async (db) => cateringAnonymousToCsv(await getAnonymousCatering(db)),
  },
  "backup.json": {
    title: "Komplette Sicherung",
    description:
      "Alle Inhalte und Gästedaten als JSON-Datei – ohne Passwörter, Gast-Codes und Anmelde-Sitzungen; vor dem Löschen unbedingt herunterladen.",
    personal: true,
    contentType: "application/json; charset=utf-8",
    build: async (db, now) => JSON.stringify(await buildBackup(db, now), null, 2),
  },
};

/** „gaesteliste-2027-05-01.csv“ – Datum in der Zeitzone der Hochzeit. */
export function exportFilename(kind: ExportKind, now: Date = new Date(), timeZone = "Europe/Berlin"): string {
  const dot = kind.lastIndexOf(".");
  return `${kind.slice(0, dot)}-${localDateStamp(now, timeZone)}${kind.slice(dot)}`;
}

/** Gemeinsame Header für Downloads mit personenbezogenen Daten. */
export function downloadHeaders(contentType: string, filename: string): HeadersInit {
  return {
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
}
