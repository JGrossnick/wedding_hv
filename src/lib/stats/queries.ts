/**
 * Statistik-Abfragen für das Admin-Dashboard (A13).
 *
 * Reine Funktionen: bekommen das Drizzle-`db`-Objekt als Parameter (testbar mit Temp-DB).
 * Kein "server-only" und keine Rechteprüfung hier – Aufrufer ist ausschließlich die DAL
 * bzw. eine Admin-Seite, die vorher `requireAdmin()` o. Ä. aufgerufen hat.
 *
 * Grundregel aller Zählungen: Es zählen nur „Einladungs-Kombinationen“
 * Gast × Programmpunkt, bei denen der Haushalt des Gasts zum Programmpunkt eingeladen ist
 * (household_events) und der Programmpunkt Zusagen erlaubt (rsvp_enabled).
 * Fehlende rsvps-Zeile = „offen“. Verwaiste rsvps (Einladung später entfernt) zählen nicht.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import type * as schema from "@/db/schema";
import {
  DIET_OPTIONS,
  type Diet,
  events,
  guests,
  householdEvents,
  householdResponses,
  households,
  photos,
  PHOTO_STATUSES,
  type PhotoStatus,
  rsvps,
  type RsvpStatus,
} from "@/db/schema";

export type Database = LibSQLDatabase<typeof schema>;

/** Status-Ausdruck: fehlende Zusage gilt als „offen“. */
const statusExpr = sql<RsvpStatus>`coalesce(${rsvps.status}, 'offen')`;

/*
 * Basis: alle eingeladenen Gast × Programmpunkt-Kombinationen (nur Zusage-Programmpunkte):
 *   FROM guests
 *   JOIN household_events ON household_id      (invitedJoin)
 *   JOIN events           ON id + rsvp_enabled (eventJoin)
 *   LEFT JOIN rsvps       ON guest + event     (rsvpJoin)
 */
const invitedJoin = eq(householdEvents.householdId, guests.householdId);
const eventJoin = and(eq(events.id, householdEvents.eventId), eq(events.rsvpEnabled, true));
const rsvpJoin = and(eq(rsvps.guestId, guests.id), eq(rsvps.eventId, events.id));

/** Programmpunkte mit Zusage in Anzeige-Reihenfolge. */
async function rsvpEvents(db: Database) {
  return db
    .select({ id: events.id, title: events.title, startsAt: events.startsAt })
    .from(events)
    .where(eq(events.rsvpEnabled, true))
    .orderBy(asc(events.sortOrder), asc(events.startsAt), asc(events.id));
}

// ---------------------------------------------------------------------------
// 1. Zusagen je Programmpunkt
// ---------------------------------------------------------------------------
export interface StatusCounts {
  zugesagt: number;
  abgesagt: number;
  offen: number;
  /** Summe = Anzahl eingeladener Personen. */
  total: number;
}

export interface EventRsvpSummary {
  eventId: number;
  title: string;
  startsAt: string;
  invitedHouseholds: number;
  adults: StatusCounts;
  children: StatusCounts;
  all: StatusCounts;
}

const emptyCounts = (): StatusCounts => ({ zugesagt: 0, abgesagt: 0, offen: 0, total: 0 });

export async function getRsvpSummaryByEvent(db: Database): Promise<EventRsvpSummary[]> {
  const [eventRows, countRows, householdRows] = await Promise.all([
    rsvpEvents(db),
    db
      .select({
      eventId: events.id,
      isChild: guests.isChild,
      status: statusExpr,
      n: sql<number>`count(*)`.mapWith(Number),
    })
      .from(guests)
      .innerJoin(householdEvents, invitedJoin)
      .innerJoin(events, eventJoin)
      .leftJoin(rsvps, rsvpJoin).groupBy(events.id, guests.isChild, statusExpr),
    db
      .select({
        eventId: householdEvents.eventId,
        n: sql<number>`count(*)`.mapWith(Number),
      })
      .from(householdEvents)
      .groupBy(householdEvents.eventId),
  ]);

  const byEvent = new Map<number, EventRsvpSummary>(
    eventRows.map((e) => [
      e.id,
      {
        eventId: e.id,
        title: e.title,
        startsAt: e.startsAt,
        invitedHouseholds: 0,
        adults: emptyCounts(),
        children: emptyCounts(),
        all: emptyCounts(),
      },
    ]),
  );
  for (const h of householdRows) {
    const s = byEvent.get(h.eventId);
    if (s) s.invitedHouseholds = h.n;
  }
  for (const r of countRows) {
    const s = byEvent.get(r.eventId);
    if (!s) continue;
    for (const bucket of [r.isChild ? s.children : s.adults, s.all]) {
      bucket[r.status] += r.n;
      bucket.total += r.n;
    }
  }
  return [...byEvent.values()];
}

// ---------------------------------------------------------------------------
// 2. Haushalte ohne (vollständige) Antwort
// ---------------------------------------------------------------------------
export interface HouseholdWithoutResponse {
  householdId: number;
  displayName: string;
  guestCount: number;
  /** Eingeladene Gast × Programmpunkt-Kombinationen. */
  totalSlots: number;
  openSlots: number;
  /** „keine“: noch gar nichts beantwortet; „teilweise“: einzelne Personen/Programmpunkte offen. */
  state: "keine" | "teilweise";
  submittedAt: string | null;
}

/**
 * Haushalte mit mindestens einer Einladung, bei denen noch etwas offen ist.
 * Haushalte ohne Einladung tauchen nicht auf (sie müssen nichts beantworten).
 */
export async function getHouseholdsWithoutResponse(
  db: Database,
): Promise<HouseholdWithoutResponse[]> {
  const [invited, slotRows, guestRows] = await Promise.all([
    db
      .selectDistinct({
        householdId: households.id,
        displayName: households.displayName,
        submittedAt: householdResponses.submittedAt,
      })
      .from(households)
      .innerJoin(householdEvents, eq(householdEvents.householdId, households.id))
      .leftJoin(householdResponses, eq(householdResponses.householdId, households.id))
      .orderBy(asc(households.displayName), asc(households.id)),
    db
      .select({
      householdId: guests.householdId,
      total: sql<number>`count(*)`.mapWith(Number),
      open: sql<number>`sum(case when ${statusExpr} = 'offen' then 1 else 0 end)`.mapWith(Number),
    })
      .from(guests)
      .innerJoin(householdEvents, invitedJoin)
      .innerJoin(events, eventJoin)
      .leftJoin(rsvps, rsvpJoin).groupBy(guests.householdId),
    db
      .select({ householdId: guests.householdId, n: sql<number>`count(*)`.mapWith(Number) })
      .from(guests)
      .groupBy(guests.householdId),
  ]);

  const slots = new Map(slotRows.map((r) => [r.householdId, r]));
  const guestCounts = new Map(guestRows.map((r) => [r.householdId, r.n]));
  const result: HouseholdWithoutResponse[] = [];
  for (const h of invited) {
    const s = slots.get(h.householdId) ?? { total: 0, open: 0 };
    // Ohne Personen (Datenpflege-Fehler) gilt ein Haushalt als offen, solange er nichts abgeschickt hat.
    const isOpen = s.open > 0 || (s.total === 0 && h.submittedAt === null);
    if (!isOpen) continue;
    result.push({
      householdId: h.householdId,
      displayName: h.displayName,
      guestCount: guestCounts.get(h.householdId) ?? 0,
      totalSlots: s.total,
      openSlots: s.open,
      state: s.open === s.total ? "keine" : "teilweise",
      submittedAt: h.submittedAt,
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// 3. Essenswünsche je Programmpunkt (nur zugesagte Gäste)
// ---------------------------------------------------------------------------
export interface EventDietDistribution {
  eventId: number;
  title: string;
  byDiet: Record<Diet, number>;
  total: number;
}

export async function getDietDistributionByEvent(db: Database): Promise<EventDietDistribution[]> {
  const [eventRows, rows] = await Promise.all([
    rsvpEvents(db),
    db
      .select({
      eventId: events.id,
      diet: guests.diet,
      n: sql<number>`count(*)`.mapWith(Number),
    })
      .from(guests)
      .innerJoin(householdEvents, invitedJoin)
      .innerJoin(events, eventJoin)
      .leftJoin(rsvps, rsvpJoin)
      .where(eq(rsvps.status, "zugesagt"))
      .groupBy(events.id, guests.diet),
  ]);
  const byEvent = new Map<number, EventDietDistribution>(
    eventRows.map((e) => [
      e.id,
      {
        eventId: e.id,
        title: e.title,
        byDiet: Object.fromEntries(DIET_OPTIONS.map((d) => [d, 0])) as Record<Diet, number>,
        total: 0,
      },
    ]),
  );
  for (const r of rows) {
    const d = byEvent.get(r.eventId);
    if (!d) continue;
    d.byDiet[r.diet] += r.n;
    d.total += r.n;
  }
  return [...byEvent.values()];
}

// ---------------------------------------------------------------------------
// 4. Allergienliste (nur Gäste mit mindestens einer Zusage UND erteilter Einwilligung)
// ---------------------------------------------------------------------------
/**
 * Allergien sind Gesundheitsdaten (Art. 9 DSGVO). Sie werden in Statistiken und Exporten nur
 * gezeigt, wenn der Haushalt eingewilligt hat (`household_responses.allergy_consent_at`).
 * Ohne Einwilligung sollten zwar gar keine Allergien gespeichert sein (Zusage-Action), der
 * Filter sichert aber auch Altdaten und Admin-Eingaben ab.
 */
export const hasAllergyConsent = sql<boolean>`${householdResponses.allergyConsentAt} is not null`;

export interface AllergyEntry {
  guestId: number;
  householdName: string;
  firstName: string;
  lastName: string;
  isChild: boolean;
  diet: Diet;
  allergies: string;
  /** Programmpunkte, zu denen die Person zugesagt hat (Anzeige-Reihenfolge). */
  events: string[];
}

export async function getAllergyList(db: Database): Promise<AllergyEntry[]> {
  const rows = await db
      .select({
    guestId: guests.id,
    householdName: households.displayName,
    firstName: guests.firstName,
    lastName: guests.lastName,
    isChild: guests.isChild,
    diet: guests.diet,
    allergies: guests.allergies,
    eventTitle: events.title,
  })
      .from(guests)
      .innerJoin(householdEvents, invitedJoin)
      .innerJoin(events, eventJoin)
      .leftJoin(rsvps, rsvpJoin)
    .innerJoin(households, eq(households.id, guests.householdId))
    .innerJoin(householdResponses, eq(householdResponses.householdId, guests.householdId))
    .where(
      and(
        eq(rsvps.status, "zugesagt"),
        hasAllergyConsent,
        sql`length(trim(coalesce(${guests.allergies}, ''))) > 0`,
      ),
    )
    .orderBy(
      asc(households.displayName),
      asc(guests.sortOrder),
      asc(guests.id),
      asc(events.sortOrder),
      asc(events.startsAt),
      asc(events.id),
    );

  const byGuest = new Map<number, AllergyEntry>();
  for (const r of rows) {
    let entry = byGuest.get(r.guestId);
    if (!entry) {
      entry = {
        guestId: r.guestId,
        householdName: r.householdName,
        firstName: r.firstName,
        lastName: r.lastName,
        isChild: r.isChild,
        diet: r.diet,
        allergies: (r.allergies ?? "").trim(),
        events: [],
      };
      byGuest.set(r.guestId, entry);
    }
    entry.events.push(r.eventTitle);
  }
  return [...byGuest.values()];
}

// ---------------------------------------------------------------------------
// 5. Foto-Speicherverbrauch
// ---------------------------------------------------------------------------
export interface PhotoStorageUsage {
  photoCount: number;
  /** Hauptdateien + Vorschauen aller gespeicherten Fotos (auch ausstehende/abgelehnte). */
  totalBytes: number;
  byStatus: Record<PhotoStatus, { count: number; bytes: number }>;
  limitBytes: number | null;
  /** totalBytes / limitBytes (0–1+, null ohne Limit). */
  usedRatio: number | null;
}

export async function getPhotoStorageUsage(
  db: Database,
  limitBytes: number | null = null,
): Promise<PhotoStorageUsage> {
  const rows = await db
    .select({
      status: photos.status,
      count: sql<number>`count(*)`.mapWith(Number),
      bytes: sql<number>`coalesce(sum(${photos.bytes} + ${photos.thumbBytes}), 0)`.mapWith(Number),
    })
    .from(photos)
    .groupBy(photos.status);

  const byStatus = Object.fromEntries(
    PHOTO_STATUSES.map((s) => [s, { count: 0, bytes: 0 }]),
  ) as PhotoStorageUsage["byStatus"];
  let photoCount = 0;
  let totalBytes = 0;
  for (const r of rows) {
    byStatus[r.status] = { count: r.count, bytes: r.bytes };
    photoCount += r.count;
    totalBytes += r.bytes;
  }
  return {
    photoCount,
    totalBytes,
    byStatus,
    limitBytes,
    usedRatio: limitBytes && limitBytes > 0 ? totalBytes / limitBytes : null,
  };
}

// ---------------------------------------------------------------------------
// 6. Gästeliste mit Zusagen (Grundlage für CSV-Export)
// ---------------------------------------------------------------------------
export type GuestEventStatus = RsvpStatus | "nicht eingeladen";

export interface GuestListRow {
  guestId: number;
  householdId: number;
  householdName: string;
  firstName: string;
  lastName: string;
  isChild: boolean;
  isCompanion: boolean;
  diet: Diet;
  /** Nur mit Einwilligung des Haushalts, sonst leer. */
  allergies: string;
  /** Einwilligung des Haushalts in die Verarbeitung von Allergie-Angaben liegt vor. */
  allergyConsent: boolean;
  /** Status je Programmpunkt, gleiche Reihenfolge wie `events`. */
  statuses: GuestEventStatus[];
  message: string;
}

export interface GuestList {
  events: { id: number; title: string; startsAt: string }[];
  rows: GuestListRow[];
}

export async function getGuestList(db: Database): Promise<GuestList> {
  const [eventRows, guestRows, invitationRows, rsvpRows] = await Promise.all([
    rsvpEvents(db),
    db
      .select({
        guestId: guests.id,
        householdId: households.id,
        householdName: households.displayName,
        firstName: guests.firstName,
        lastName: guests.lastName,
        isChild: guests.isChild,
        isCompanion: guests.isCompanion,
        diet: guests.diet,
        allergies: guests.allergies,
        allergyConsentAt: householdResponses.allergyConsentAt,
        message: householdResponses.message,
      })
      .from(guests)
      .innerJoin(households, eq(households.id, guests.householdId))
      .leftJoin(householdResponses, eq(householdResponses.householdId, households.id))
      .orderBy(asc(households.displayName), asc(households.id), asc(guests.sortOrder), asc(guests.id)),
    db.select().from(householdEvents),
    db.select({ guestId: rsvps.guestId, eventId: rsvps.eventId, status: rsvps.status }).from(rsvps),
  ]);

  const invited = new Set(invitationRows.map((i) => `${i.householdId}:${i.eventId}`));
  const status = new Map(rsvpRows.map((r) => [`${r.guestId}:${r.eventId}`, r.status]));

  return {
    events: eventRows,
    rows: guestRows.map((g) => ({
      guestId: g.guestId,
      householdId: g.householdId,
      householdName: g.householdName,
      firstName: g.firstName,
      lastName: g.lastName,
      isChild: g.isChild,
      isCompanion: g.isCompanion,
      diet: g.diet,
      allergies: g.allergyConsentAt ? (g.allergies ?? "").trim() : "",
      allergyConsent: g.allergyConsentAt !== null,
      message: (g.message ?? "").trim(),
      statuses: eventRows.map((e): GuestEventStatus =>
        invited.has(`${g.householdId}:${e.id}`)
          ? (status.get(`${g.guestId}:${e.id}`) ?? "offen")
          : "nicht eingeladen",
      ),
    })),
  };
}
