/**
 * Zentrale Einstellungs-Schlüssel (Tabelle `settings`, Werte als Text gespeichert).
 *
 * Jeder Schlüssel hat ein zod-Schema, das den gespeicherten Text in den typisierten Wert
 * überführt, einen Platzhalter-Default (A10: im Admin änderbar) und eine deutsche Beschriftung
 * für das Einstellungsformular. Fehlende oder ungültige Werte fallen auf den Default zurück –
 * die Website bleibt so immer darstellbar.
 *
 * Kein "server-only": wird auch vom Seed-Skript und von Tests benutzt. Enthält keine Geheimnisse.
 */
import { z } from "zod";

const MiB = 1024 * 1024;

const text = (max: number) => z.string().trim().min(1, "Bitte ausfüllen.").max(max);
/** ISO-8601 mit Zeitzonen-Offset, z. B. „2027-09-18T14:00:00+02:00“. */
const isoDateTime = z.iso.datetime({ offset: true, message: "Bitte Datum und Uhrzeit angeben." });
/** Ganzzahl als Text (nur Ziffern; leere Eingabe ist ungültig, nicht 0). */
const int = (min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, "Bitte eine ganze Zahl angeben.")
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
/** Akzeptiert „true“/„false“ (sowie „1“/„0“, „ja“-artige Werte gemäß zod.stringbool). */
const bool = z.stringbool();

export const SETTINGS = {
  site_title: {
    label: "Titel der Website",
    schema: text(80),
    default: "Unsere Hochzeit",
  },
  /** Getrennte Namen (geschlechtsneutral); Anzeige „A & B“ über `coupleNames()`. */
  partner_1_name: {
    label: "Vorname Person 1",
    schema: text(60),
    default: "Viviane",
  },
  partner_2_name: {
    label: "Vorname Person 2",
    schema: text(60),
    default: "Hannes",
  },
  wedding_date: {
    label: "Datum und Uhrzeit der Hochzeit",
    schema: isoDateTime,
    // Datum fest (18.09.2027), Uhrzeit ist Platzhalter.
    default: "2027-09-18T14:00:00+02:00",
  },
  wedding_place: {
    label: "Ort (Kurzform für die Startseite)",
    schema: text(120),
    default: "Ort der Feier",
  },
  timezone: {
    label: "Zeitzone für Anzeigen",
    schema: z.string().refine(isValidTimeZone, "Unbekannte Zeitzone."),
    default: "Europe/Berlin",
  },
  rsvp_deadline: {
    label: "Zusage möglich bis",
    schema: isoDateTime,
    default: "2027-07-31T23:59:59+02:00",
  },
  contact_email: {
    label: "Kontakt-E-Mail",
    schema: z.email("Bitte eine gültige E-Mail-Adresse angeben."),
    default: "hochzeit@example.org",
  },
  photo_uploads_enabled: {
    label: "Foto-Uploads erlaubt",
    schema: bool,
    default: "true",
  },
  photos_require_approval: {
    label: "Gast-Fotos erst nach Freigabe sichtbar",
    schema: bool,
    default: "true",
  },
  /**
   * Upload-Stopp: Summe aller gespeicherten Fotos (inkl. Vorschauen).
   * Default 800 MB ≈ 80 % des Vercel-Blob-Hobby-Speichers (1 GB) – siehe PLAN §7.
   */
  photo_storage_limit_bytes: {
    label: "Speicher-Obergrenze für Fotos (Bytes)",
    schema: int(10 * MiB, 50 * 1024 * MiB),
    default: String(800 * 1000 * 1000),
  },
  /** Maximale Größe einer hochgeladenen Originaldatei (vor dem Verkleinern). */
  upload_max_bytes: {
    label: "Maximale Dateigröße pro Upload (Bytes)",
    schema: int(100 * 1024, 50 * MiB),
    default: String(15 * MiB),
  },
  /** Längste Bildkante des gespeicherten Fotos nach dem Verkleinern (Pixel, Server: höchstens 2048). */
  photo_max_dimension: {
    label: "Maximale Bildkante nach Verkleinerung (px)",
    schema: int(640, 2048),
    default: "1600",
  },
  /** Paarfoto im Torbogen der Startseite (ID eines freigegebenen Fotos; 0 = Platzhalter). */
  hero_photo_id: {
    label: "Paarfoto auf der Startseite (Foto-Nummer, 0 = keins)",
    schema: int(0, 1_000_000_000),
    default: "0",
  },
  /**
   * Adresse der Website für QR-Codes und Druckbogen, z. B. „https://hochzeit.example.org“.
   * Leer = automatisch (Vercel-Produktionsadresse bzw. aufgerufene Adresse).
   */
  public_url: {
    label: "Adresse der Website für QR-Codes (leer = automatisch)",
    schema: z.union([
      z.literal(""),
      z.url({ protocol: /^https?$/, message: "Bitte eine vollständige Adresse mit https:// angeben." }),
    ]),
    default: "",
  },
} as const satisfies Record<string, SettingDefinition>;

interface SettingDefinition {
  label: string;
  /** Eingabe ist immer der gespeicherte Text. */
  schema: z.ZodType<unknown, string>;
  /** Default als gespeicherter Text (muss das Schema erfüllen – per Unit-Test geprüft). */
  default: string;
}

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.output<(typeof SETTINGS)[K]["schema"]>;
export type Settings = { [K in SettingKey]: SettingValue<K> };

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS, key);
}

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("de-DE", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Parst einen gespeicherten Text für einen Schlüssel. */
export function parseSetting<K extends SettingKey>(key: K, raw: string) {
  return (SETTINGS[key].schema as unknown as z.ZodType<SettingValue<K>, string>).safeParse(raw);
}

/**
 * Validiert eine Eingabe (Formular-Text) und liefert den zu speichernden Text.
 * Wirft keinen Fehler, sondern gibt das zod-Ergebnis zurück.
 */
export function serializeSetting(
  key: SettingKey,
  input: string,
): { success: true; value: string } | { success: false; error: z.ZodError } {
  const parsed = parseSetting(key, input);
  if (!parsed.success) return { success: false, error: parsed.error };
  const v = parsed.data as unknown;
  return { success: true, value: typeof v === "string" ? v : String(v) };
}

/**
 * Baut aus DB-Zeilen ein vollständiges, typisiertes Settings-Objekt.
 * Unbekannte Schlüssel werden ignoriert, fehlende/ungültige durch Defaults ersetzt
 * (`invalidKeys` meldet die ungültigen für das Admin-Dashboard).
 */
export function resolveSettings(rows: ReadonlyArray<{ key: string; value: string }>): {
  settings: Settings;
  invalidKeys: SettingKey[];
} {
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const result: Record<string, unknown> = {};
  const invalidKeys: SettingKey[] = [];
  for (const key of SETTING_KEYS) {
    const raw = stored.get(key);
    if (raw !== undefined) {
      const parsed = parseSetting(key, raw);
      if (parsed.success) {
        result[key] = parsed.data;
        continue;
      }
      invalidKeys.push(key);
    }
    result[key] = (parseSetting(key, SETTINGS[key].default) as { data: unknown }).data;
  }
  return { settings: result as Settings, invalidKeys };
}

/** Anzeigename des Brautpaars, z. B. „Viviane & Hannes“. */
export function coupleNames(s: Pick<Settings, "partner_1_name" | "partner_2_name">): string {
  return `${s.partner_1_name} & ${s.partner_2_name}`;
}

/** Defaults als Zeilen – für das Seed-Skript. */
export function defaultSettingRows(): { key: SettingKey; value: string }[] {
  return SETTING_KEYS.map((key) => ({ key, value: SETTINGS[key].default }));
}

/** Fachliche Prüfung über mehrere Schlüssel hinweg (für das Einstellungsformular). */
export function crossCheckSettings(s: Settings): string[] {
  const problems: string[] = [];
  if (Date.parse(s.rsvp_deadline) > Date.parse(s.wedding_date)) {
    problems.push("Die Zusage-Frist liegt nach dem Hochzeitsdatum.");
  }
  if (s.upload_max_bytes > s.photo_storage_limit_bytes) {
    problems.push("Die maximale Uploadgröße ist größer als die Speicher-Obergrenze.");
  }
  return problems;
}
