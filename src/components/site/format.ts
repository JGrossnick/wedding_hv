/*
 * Datums-/Zeitformatierung für die Anzeige (Deutsch, Zeitzone Berlin).
 * Feste Zeitzone, damit Server und Browser identisch formatieren.
 */
const TIME_ZONE = "Europe/Berlin";

export type DateInput = Date | string;

const toDate = (value: DateInput) => (value instanceof Date ? value : new Date(value));

/** „18.09.2027“ – wie auf der Einladungskarte. */
export function formatDateShort(value: DateInput) {
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TIME_ZONE }).format(toDate(value));
}

/** „Samstag, 18. September 2027“ */
export function formatDateLong(value: DateInput) {
  return new Intl.DateTimeFormat("de-DE", { dateStyle: "full", timeZone: TIME_ZONE }).format(toDate(value));
}

/** „18. September 2027“ */
export function formatDateMedium(value: DateInput) {
  return new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: TIME_ZONE }).format(toDate(value));
}

/** „14:30“ (ohne „Uhr“ – das ergänzt die Komponente) */
export function formatTime(value: DateInput) {
  return new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE }).format(toDate(value));
}

/** ISO-String für `<time dateTime>` */
export function toIso(value: DateInput) {
  return toDate(value).toISOString();
}
