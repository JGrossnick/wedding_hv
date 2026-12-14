/**
 * Löschfristen (PLAN §8, Entscheidung 14.12.2026):
 * - Planungsdaten (Zusagen, Essenswünsche, Allergien, Nachrichten, Gästeliste): 3 Monate nach der Hochzeit
 * - Fotos & Blog: 12 Monate nach der Hochzeit
 *
 * Reine Funktionen ohne DB. Gerechnet wird mit dem KALENDERDATUM der Hochzeit in der Zeitzone
 * der Website (Setting `timezone`), nicht in UTC: „18.09.2027 + 3 Monate“ = 18.12.2027.
 * Gibt es den Tag im Zielmonat nicht, gilt der letzte Tag des Monats
 * (31.05. + 3 Monate = 31.08.; 30.11.2027 + 3 Monate = 29.02.2028; 29.02.2028 + 12 Monate = 28.02.2029).
 * Fällig ist eine Frist ab 00:00 Uhr Ortszeit des Stichtags.
 *
 * Es wird NIE automatisch gelöscht: Die Fristen lösen nur Hinweise aus, gelöscht wird erst nach
 * einem bewussten Admin-Klick mit doppelter Bestätigung (Schutz vor Fehlbedienung und Datenverlust,
 * z. B. bei verschobener Hochzeit oder falsch eingetragenem Datum).
 */

export const RETENTION_MONTHS = { planning: 3, media: 12 } as const;
export type RetentionKind = keyof typeof RETENTION_MONTHS;

export type CalendarDate = { year: number; month: number; day: number };

/** Kalenderdatum eines Zeitpunkts in einer Zeitzone. */
export function calendarDateIn(instant: Date, timeZone: string): CalendarDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Addiert Kalendermonate; ungültige Tage werden auf den Monatsletzten gekürzt. */
export function addMonthsClamped(date: CalendarDate, months: number): CalendarDate {
  const index = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

/** Versatz der Zeitzone zu UTC (ms) zu einem Zeitpunkt. */
function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** 00:00 Uhr Ortszeit eines Kalenderdatums als UTC-Zeitpunkt. */
export function startOfDayIn(date: CalendarDate, timeZone: string): Date {
  const guess = Date.UTC(date.year, date.month - 1, date.day);
  let result = guess - zoneOffsetMs(guess, timeZone);
  // Zweiter Durchgang für Tage mit Zeitumstellung.
  result = guess - zoneOffsetMs(result, timeZone);
  return new Date(result);
}

export const formatCalendarDate = (d: CalendarDate) =>
  `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

export interface RetentionDeadline {
  kind: RetentionKind;
  months: number;
  /** Stichtag als „JJJJ-MM-TT“ (Ortszeit). */
  date: string;
  /** Fällig ab (00:00 Ortszeit des Stichtags). */
  dueAt: Date;
}

export interface RetentionDeadlines {
  weddingDate: string;
  planning: RetentionDeadline;
  media: RetentionDeadline;
}

/** Berechnet die Stichtage aus dem Hochzeitsdatum (ISO-Text oder Date). */
export function computeRetentionDeadlines(weddingDate: string | Date, timeZone = "Europe/Berlin"): RetentionDeadlines {
  const instant = weddingDate instanceof Date ? weddingDate : new Date(weddingDate);
  if (Number.isNaN(instant.getTime())) throw new RangeError("Ungültiges Hochzeitsdatum.");
  const wedding = calendarDateIn(instant, timeZone);
  const deadline = (kind: RetentionKind): RetentionDeadline => {
    const date = addMonthsClamped(wedding, RETENTION_MONTHS[kind]);
    return { kind, months: RETENTION_MONTHS[kind], date: formatCalendarDate(date), dueAt: startOfDayIn(date, timeZone) };
  };
  return { weddingDate: formatCalendarDate(wedding), planning: deadline("planning"), media: deadline("media") };
}

export interface RetentionStatus {
  deadline: RetentionDeadline;
  due: boolean;
  /** Ganze Tage bis zur Fälligkeit (0, sobald fällig). */
  daysUntilDue: number;
}

export function retentionStatus(deadline: RetentionDeadline, now: Date = new Date()): RetentionStatus {
  const diff = deadline.dueAt.getTime() - now.getTime();
  return { deadline, due: diff <= 0, daysUntilDue: diff <= 0 ? 0 : Math.ceil(diff / 86_400_000) };
}
