/**
 * Zusage lesen und speichern – DB-gebunden, ohne Request (testbar gegen Temp-DB).
 * Aufrufer (Seite/Action) holen Haushalt und Sitzung IMMER aus der DAL, nie aus dem Formular.
 *
 * Gesundheitsdaten (Allergien) und Zusagen: nie in `use cache`, immer frisch (SECURITY.md §7).
 */
import "server-only";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { events, guests, householdEvents, householdResponses, households, rsvps, type Diet } from "@/db/schema";
import type { Db, DbOrTx } from "@/lib/dal-core";
import { evaluateRsvp, RSVP_MESSAGES, type RsvpErrorCode } from "./rules";
import type { FieldErrors, HouseholdRsvpContext, RsvpAnswer, RsvpSubmission } from "./types";

/** Stand des Haushalts für die Regeln. */
export async function loadRsvpContext(db: DbOrTx, householdId: number, deadline: Date): Promise<HouseholdRsvpContext | null> {
  const household = await db
    .select({ id: households.id, maxCompanions: households.maxCompanions, childrenAllowed: households.childrenAllowed })
    .from(households)
    .where(eq(households.id, householdId))
    .get();
  if (!household) return null;
  const response = await db
    .select({ version: householdResponses.version, consentAt: householdResponses.allergyConsentAt })
    .from(householdResponses)
    .where(eq(householdResponses.householdId, householdId))
    .get();
  const guestRows = await db
    .select({
      id: guests.id,
      householdId: guests.householdId,
      firstName: guests.firstName,
      lastName: guests.lastName,
      isChild: guests.isChild,
      isCompanion: guests.isCompanion,
      addedByHousehold: guests.addedByHousehold,
    })
    .from(guests)
    .where(eq(guests.householdId, householdId))
    .orderBy(asc(guests.sortOrder), asc(guests.id));
  const invited = await db
    .select({ id: events.id, rsvpEnabled: events.rsvpEnabled })
    .from(householdEvents)
    .innerJoin(events, eq(events.id, householdEvents.eventId))
    .where(eq(householdEvents.householdId, householdId))
    .orderBy(asc(events.sortOrder), asc(events.startsAt), asc(events.id));
  return {
    householdId,
    maxCompanions: household.maxCompanions,
    childrenAllowed: household.childrenAllowed,
    deadline,
    currentVersion: response?.version ?? 0,
    currentConsentAt: response?.consentAt ?? null,
    guests: guestRows,
    rsvpEventIds: invited.filter((e) => e.rsvpEnabled).map((e) => e.id),
    invitedEventIds: invited.map((e) => e.id),
  };
}

export type SaveRsvpResult =
  | { ok: true; version: number }
  | { ok: false; code: RsvpErrorCode | "missing"; message: string; fieldErrors?: FieldErrors };

class RollbackConflict extends Error {}

/**
 * Prüft die Regeln und speichert ALLES in EINER Transaktion (Gäste, Zusagen, Nachricht,
 * Einwilligung, Version). Die Version wird mit `UPDATE … WHERE version = ?` hochgezählt –
 * 0 Zeilen ⇒ Konflikt ⇒ Rollback, nichts wird überschrieben (Logik-Regel 6).
 */
export async function saveRsvp(
  db: Db,
  input: { householdId: number; sessionId: string | null; deadline: Date; submission: RsvpSubmission; now?: Date },
): Promise<SaveRsvpResult> {
  const now = input.now ?? new Date();
  try {
    return await db.transaction(async (tx) => {
      const ctx = await loadRsvpContext(tx, input.householdId, input.deadline);
      if (!ctx) return { ok: false, code: "missing", message: RSVP_MESSAGES.forbidden } as const;
      const evaluation = evaluateRsvp(ctx, input.submission, now);
      if (!evaluation.ok) return evaluation;
      const { plan } = evaluation;
      const nowIso = now.toISOString();

      // 1. Version prüfen + hochzählen (zuerst, damit parallele Speicherungen sofort scheitern).
      let newVersion: number;
      if (ctx.currentVersion === 0) {
        const inserted = await tx
          .insert(householdResponses)
          .values({
            householdId: ctx.householdId,
            message: plan.message,
            submittedAt: plan.submittedAt,
            allergyConsentAt: plan.allergyConsentAt,
            version: 1,
          })
          .onConflictDoNothing()
          .returning({ version: householdResponses.version });
        if (inserted.length !== 1) throw new RollbackConflict();
        newVersion = 1;
      } else {
        const updated = await tx
          .update(householdResponses)
          .set({
            message: plan.message,
            allergyConsentAt: plan.allergyConsentAt,
            submittedAt: sql`coalesce(${householdResponses.submittedAt}, ${plan.submittedAt})`,
            version: sql`${householdResponses.version} + 1`,
            updatedAt: nowIso,
          })
          .where(and(eq(householdResponses.householdId, ctx.householdId), eq(householdResponses.version, ctx.currentVersion)))
          .returning({ version: householdResponses.version });
        if (updated.length !== 1) throw new RollbackConflict();
        newVersion = updated[0].version;
      }

      // 2. Entfernte (nur vom Haushalt angelegte) Personen löschen – Zusagen per Cascade.
      if (plan.removals.length > 0) {
        await tx
          .delete(guests)
          .where(
            and(
              eq(guests.householdId, ctx.householdId),
              eq(guests.addedByHousehold, true),
              inArray(guests.id, plan.removals),
            ),
          );
      }

      // 3. Bestehende Personen aktualisieren (immer an den Haushalt gebunden).
      for (const u of plan.updates) {
        await tx
          .update(guests)
          .set({
            diet: u.diet,
            allergies: u.allergies,
            ...(u.firstName !== undefined ? { firstName: u.firstName, lastName: u.lastName ?? "" } : {}),
          })
          .where(and(eq(guests.id, u.id), eq(guests.householdId, ctx.householdId)));
      }

      // 4. Neue Begleitpersonen/Kinder anlegen.
      const newIds = new Map<string, number>();
      let sortOrder = ctx.guests.length;
      for (const g of plan.inserts) {
        const [row] = await tx
          .insert(guests)
          .values({
            householdId: ctx.householdId,
            firstName: g.firstName,
            lastName: g.lastName,
            isCompanion: g.kind === "companion",
            isChild: g.kind === "child",
            addedByHousehold: true,
            diet: g.diet,
            allergies: g.allergies,
            sortOrder: 100 + sortOrder++,
          })
          .returning({ id: guests.id });
        newIds.set(g.key, row.id);
      }

      // 5. Zusagen speichern (Upsert).
      for (const a of plan.answers) {
        const guestId = "id" in a.guestRef ? a.guestRef.id : newIds.get(a.guestRef.key)!;
        await tx
          .insert(rsvps)
          .values({ guestId, eventId: a.eventId, status: a.status, updatedBySession: input.sessionId, updatedAt: nowIso })
          .onConflictDoUpdate({
            target: [rsvps.guestId, rsvps.eventId],
            set: { status: a.status, updatedBySession: input.sessionId, updatedAt: nowIso },
          });
      }

      // 6. Zusagen zu Programmpunkten, zu denen der Haushalt nicht (mehr) eingeladen ist, aufräumen.
      const householdGuestIds = tx.select({ id: guests.id }).from(guests).where(eq(guests.householdId, ctx.householdId));
      await tx
        .delete(rsvps)
        .where(
          and(
            inArray(rsvps.guestId, householdGuestIds),
            ctx.invitedEventIds.length > 0 ? notInArray(rsvps.eventId, ctx.invitedEventIds) : sql`1 = 1`,
          ),
        );

      return { ok: true, version: newVersion } as const;
    });
  } catch (error) {
    if (error instanceof RollbackConflict) return { ok: false, code: "conflict", message: RSVP_MESSAGES.conflict };
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Lesen für die Seite (DTO für das Client-Formular)
// ---------------------------------------------------------------------------
export type RsvpGuestView = {
  id: number;
  firstName: string;
  lastName: string;
  isChild: boolean;
  isCompanion: boolean;
  removable: boolean;
  diet: Diet;
  allergies: string;
  answers: Record<number, RsvpAnswer | undefined>;
};

export type RsvpEventView = { id: number; title: string; startsAt: string; locationName: string | null };

export type RsvpView = {
  version: number;
  submittedAt: string | null;
  message: string;
  allergyConsent: boolean;
  maxCompanions: number;
  childrenAllowed: boolean;
  events: RsvpEventView[];
  guests: RsvpGuestView[];
};

/** Aktueller Stand für das Formular. Nur für den Haushalt der Sitzung aufrufen! */
export async function loadRsvpView(db: DbOrTx, householdId: number): Promise<RsvpView | null> {
  const household = await db
    .select({ maxCompanions: households.maxCompanions, childrenAllowed: households.childrenAllowed })
    .from(households)
    .where(eq(households.id, householdId))
    .get();
  if (!household) return null;
  const response = await db
    .select()
    .from(householdResponses)
    .where(eq(householdResponses.householdId, householdId))
    .get();
  const eventRows = await db
    .select({ id: events.id, title: events.title, startsAt: events.startsAt, locationName: events.locationName })
    .from(householdEvents)
    .innerJoin(events, eq(events.id, householdEvents.eventId))
    .where(and(eq(householdEvents.householdId, householdId), eq(events.rsvpEnabled, true)))
    .orderBy(asc(events.sortOrder), asc(events.startsAt), asc(events.id));
  const guestRows = await db
    .select()
    .from(guests)
    .where(eq(guests.householdId, householdId))
    .orderBy(asc(guests.sortOrder), asc(guests.id));
  const answerRows =
    guestRows.length === 0
      ? []
      : await db
          .select({ guestId: rsvps.guestId, eventId: rsvps.eventId, status: rsvps.status })
          .from(rsvps)
          .where(inArray(rsvps.guestId, guestRows.map((g) => g.id)));
  const eventIds = new Set(eventRows.map((e) => e.id));
  return {
    version: response?.version ?? 0,
    submittedAt: response?.submittedAt ?? null,
    message: response?.message ?? "",
    allergyConsent: Boolean(response?.allergyConsentAt),
    maxCompanions: household.maxCompanions,
    childrenAllowed: household.childrenAllowed,
    events: eventRows,
    guests: guestRows.map((g) => {
      const answers: Record<number, RsvpAnswer | undefined> = {};
      for (const a of answerRows) {
        if (a.guestId === g.id && eventIds.has(a.eventId) && a.status !== "offen") answers[a.eventId] = a.status;
      }
      return {
        id: g.id,
        firstName: g.firstName,
        lastName: g.lastName,
        isChild: g.isChild,
        isCompanion: g.isCompanion,
        removable: g.addedByHousehold,
        diet: g.diet,
        allergies: g.allergies ?? "",
        answers,
      };
    }),
  };
}

/** Zusammenfassung „Person → Programmpunkt → Antwort“ für Bestätigung und Startseite. */
export function summarizeRsvp(view: RsvpView) {
  return view.guests.map((g) => ({
    name: [g.firstName, g.lastName].filter(Boolean).join(" "),
    answers: view.events.map((e) => ({ event: e.title, answer: g.answers[e.id] ?? ("offen" as const) })),
  }));
}
