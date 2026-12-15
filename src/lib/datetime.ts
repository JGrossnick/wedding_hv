/**
 * Umrechnung zwischen `<input type="datetime-local">` (Ortszeit Europe/Berlin, wie die Anzeige
 * in src/components/site/format.ts) und gespeicherten ISO-Zeitpunkten (UTC).
 * Rein, ohne Abhängigkeiten – auch im Client nutzbar.
 */
export const DISPLAY_TIME_ZONE = "Europe/Berlin";

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** Offset der Zeitzone zu UTC in Minuten für einen Zeitpunkt (z. B. +120 im Sommer). */
export function timeZoneOffsetMinutes(date: Date, timeZone = DISPLAY_TIME_ZONE): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - (date.getTime() - date.getUTCMilliseconds())) / 60000);
}

/** „2027-09-18T14:00“ (Berliner Ortszeit) → Date. Ungültig → null. */
export function zonedLocalToDate(local: string, timeZone = DISPLAY_TIME_ZONE): Date | null {
  const m = LOCAL_PATTERN.exec(local.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || (s ?? 0) > 59) return null;
  // 31.02. o. Ä. nicht still in den Folgemonat verschieben.
  if (new Date(Date.UTC(y, mo - 1, d)).getUTCDate() !== d) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi, s || 0);
  // Zwei Iterationen genügen auch an Tagen mit Zeitumstellung.
  let ts = guess - timeZoneOffsetMinutes(new Date(guess), timeZone) * 60000;
  ts = guess - timeZoneOffsetMinutes(new Date(ts), timeZone) * 60000;
  const date = new Date(ts);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Frist aus `datetime-local` (Minutengenauigkeit): ohne Sekundenangabe gilt sie bis zum ENDE der
 * Minute („23:59“ → 23:59:59). Sonst würde jedes erneute Speichern der Einstellungen eine Frist von
 * 23:59:59 still auf 23:59:00 vorziehen.
 */
export function deadlineLocalToDate(local: string, timeZone = DISPLAY_TIME_ZONE): Date | null {
  const date = zonedLocalToDate(local, timeZone);
  if (!date) return null;
  const hasSeconds = LOCAL_PATTERN.exec(local.trim())?.[6] !== undefined;
  return hasSeconds ? date : new Date(date.getTime() + 59_000);
}

/** ISO-Zeitpunkt → Wert für `datetime-local` in Berliner Ortszeit („2027-09-18T14:00“). */
export function isoToZonedLocal(iso: string | null | undefined, timeZone = DISPLAY_TIME_ZONE): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const shifted = new Date(date.getTime() + timeZoneOffsetMinutes(date, timeZone) * 60000);
  return shifted.toISOString().slice(0, 16);
}

/** Date → ISO mit Offset der Zeitzone, z. B. „2027-09-18T14:00:00+02:00“ (für Einstellungen). */
export function toZonedOffsetIso(date: Date, timeZone = DISPLAY_TIME_ZONE): string {
  const offset = timeZoneOffsetMinutes(date, timeZone);
  const local = new Date(date.getTime() + offset * 60000).toISOString().slice(0, 19);
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  return `${local}${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}
