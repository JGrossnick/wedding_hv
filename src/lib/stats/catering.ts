/**
 * Catering-Auswertungen je Programmpunkt (PLAN §8: „beide: mit Namen und anonym“).
 *
 * - Es zählen nur zugesagte Personen (eingeladen + `rsvp_enabled`, Status „zugesagt“).
 * - Allergien nur mit Einwilligung des Haushalts (Art. 9 DSGVO, `allergy_consent_at`).
 * - Erwachsene und Kinder werden getrennt ausgewiesen.
 *
 * Reine Funktionen mit `db` als Parameter; Rechteprüfung macht der Aufrufer.
 */
import { and, asc, eq } from "drizzle-orm";
import { DIET_OPTIONS, type Diet, events, guests, householdEvents, householdResponses, households, rsvps } from "@/db/schema";
import type { Database } from "./queries";

const invitedJoin = eq(householdEvents.householdId, guests.householdId);
const eventJoin = and(eq(events.id, householdEvents.eventId), eq(events.rsvpEnabled, true));
const rsvpJoin = and(eq(rsvps.guestId, guests.id), eq(rsvps.eventId, events.id));

export interface CateringPerson {
  eventId: number;
  eventTitle: string;
  householdName: string;
  firstName: string;
  lastName: string;
  isChild: boolean;
  diet: Diet;
  /** Leer ohne Einwilligung oder ohne Angabe. */
  allergies: string;
}

/** Alle zugesagten Personen je Programmpunkt (Programmpunkt-, dann Haushalts-Reihenfolge). */
export async function getCateringPersons(db: Database): Promise<CateringPerson[]> {
  const rows = await db
    .select({
      eventId: events.id,
      eventTitle: events.title,
      householdName: households.displayName,
      firstName: guests.firstName,
      lastName: guests.lastName,
      isChild: guests.isChild,
      diet: guests.diet,
      allergies: guests.allergies,
      consentAt: householdResponses.allergyConsentAt,
    })
    .from(guests)
    .innerJoin(householdEvents, invitedJoin)
    .innerJoin(events, eventJoin)
    .innerJoin(rsvps, rsvpJoin)
    .innerJoin(households, eq(households.id, guests.householdId))
    .leftJoin(householdResponses, eq(householdResponses.householdId, guests.householdId))
    .where(eq(rsvps.status, "zugesagt"))
    .orderBy(
      asc(events.sortOrder),
      asc(events.startsAt),
      asc(events.id),
      asc(households.displayName),
      asc(households.id),
      asc(guests.sortOrder),
      asc(guests.id),
    );
  return rows.map(({ consentAt, allergies, ...r }) => ({
    ...r,
    allergies: consentAt ? (allergies ?? "").trim() : "",
  }));
}

export interface AdultChildCount {
  adults: number;
  children: number;
  total: number;
}

export interface AnonymousCatering {
  eventId: number;
  eventTitle: string;
  persons: AdultChildCount;
  byDiet: Record<Diet, AdultChildCount>;
  /** Gruppierte Allergie-Angaben, absteigend nach Häufigkeit. */
  allergies: ({ label: string } & AdultChildCount)[];
  /** Personen mit mindestens einer Allergie-Angabe. */
  personsWithAllergies: AdultChildCount;
}

const zero = (): AdultChildCount => ({ adults: 0, children: 0, total: 0 });
const bump = (c: AdultChildCount, isChild: boolean) => {
  if (isChild) c.children++;
  else c.adults++;
  c.total++;
};

/**
 * Zerlegt eine Freitext-Angabe in einzelne Allergien: Trennzeichen `,` `;` `/` `+` `&`,
 * Zeilenumbruch und das Wort „und“. Leere Teile entfallen, Mehrfachnennungen zählen einmal.
 */
export function splitAllergies(text: string): string[] {
  const parts = text
    .split(/[,;/+&\n\r]|\s+und\s+/i)
    .map((p) => p.trim().replace(/\s+/g, " ").replace(/[.!]+$/, ""))
    .filter((p) => p.length > 0);
  const seen = new Set<string>();
  return parts.filter((p) => {
    const key = allergyKey(p);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Gruppierschlüssel: Groß/Klein und Umlaute-Schreibweisen egal („Nüsse“ = „nuesse“ = „NÜSSE“). */
export function allergyKey(label: string): string {
  return label
    .toLocaleLowerCase("de-DE")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .replace(/\s+/g, " ")
    .trim();
}

/** Anonyme Auswertung (keine Namen) aus der namentlichen Liste. */
export function summarizeCatering(
  eventsInOrder: readonly { id: number; title: string }[],
  persons: readonly CateringPerson[],
): AnonymousCatering[] {
  const result = new Map<number, AnonymousCatering & { groups: Map<string, { label: string } & AdultChildCount> }>();
  for (const e of eventsInOrder) {
    result.set(e.id, {
      eventId: e.id,
      eventTitle: e.title,
      persons: zero(),
      byDiet: Object.fromEntries(DIET_OPTIONS.map((d) => [d, zero()])) as Record<Diet, AdultChildCount>,
      allergies: [],
      personsWithAllergies: zero(),
      groups: new Map(),
    });
  }
  for (const p of persons) {
    const r = result.get(p.eventId);
    if (!r) continue;
    bump(r.persons, p.isChild);
    bump(r.byDiet[p.diet], p.isChild);
    const items = p.allergies ? splitAllergies(p.allergies) : [];
    if (items.length > 0) bump(r.personsWithAllergies, p.isChild);
    for (const item of items) {
      const key = allergyKey(item);
      let g = r.groups.get(key);
      if (!g) {
        g = { label: item, ...zero() };
        r.groups.set(key, g);
      }
      bump(g, p.isChild);
    }
  }
  return [...result.values()].map(({ groups, ...r }) => ({
    ...r,
    allergies: [...groups.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "de")),
  }));
}

/** Programmpunkte mit Zusage in Anzeige-Reihenfolge. */
export async function getRsvpEventList(db: Database) {
  return db
    .select({ id: events.id, title: events.title })
    .from(events)
    .where(eq(events.rsvpEnabled, true))
    .orderBy(asc(events.sortOrder), asc(events.startsAt), asc(events.id));
}

export async function getAnonymousCatering(db: Database): Promise<AnonymousCatering[]> {
  const [eventList, persons] = await Promise.all([getRsvpEventList(db), getCateringPersons(db)]);
  return summarizeCatering(eventList, persons);
}
