/**
 * Zusage speichern gegen eine echte Temp-DB: Transaktion, Versionsprüfung, Haushaltsbindung,
 * Aufräumen, Einwilligung.
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { events, guests, householdEvents, householdResponses, households, rsvps } from "@/db/schema";
import type { Db } from "@/lib/dal-core";
import { loadRsvpView, saveRsvp } from "@/lib/rsvp/store";
import { addGuest, updateGuest, updateHousehold } from "@/lib/admin/households";
import type { RsvpSubmission } from "@/lib/rsvp/types";
import { createTestDb } from "./helpers/test-db";

let db: Db;
let cleanup: () => void;
const DEADLINE = new Date("2027-07-31T21:59:59.000Z");
const NOW = new Date("2027-06-01T10:00:00.000Z");
let hA: number, hB: number, eFeier: number, eBrunch: number, eInfo: number, gAnna: number, gBob: number;

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());

beforeEach(async () => {
  await db.delete(households);
  await db.delete(events);
  [{ id: eFeier }, { id: eBrunch }, { id: eInfo }] = await db
    .insert(events)
    .values([
      { title: "Feier", startsAt: "2027-09-18T12:00:00.000Z", sortOrder: 1 },
      { title: "Brunch", startsAt: "2027-09-19T08:00:00.000Z", sortOrder: 2 },
      { title: "Sektempfang", startsAt: "2027-09-18T11:00:00.000Z", sortOrder: 0, rsvpEnabled: false },
    ])
    .returning({ id: events.id });
  [{ id: hA }, { id: hB }] = await db
    .insert(households)
    .values([
      { displayName: "A", codeHash: "a", maxCompanions: 1 },
      { displayName: "B", codeHash: "b" },
    ])
    .returning({ id: households.id });
  await db.insert(householdEvents).values([
    { householdId: hA, eventId: eFeier },
    { householdId: hA, eventId: eInfo },
    { householdId: hB, eventId: eFeier },
    { householdId: hB, eventId: eBrunch },
  ]);
  [{ id: gAnna }, { id: gBob }] = await db
    .insert(guests)
    .values([
      { householdId: hA, firstName: "Anna" },
      { householdId: hB, firstName: "Bob" },
    ])
    .returning({ id: guests.id });
});

function submission(overrides: Partial<RsvpSubmission> = {}): RsvpSubmission {
  return {
    version: 0,
    guests: [{ id: gAnna, diet: "vegan", allergies: "", remove: false, answers: new Map([[eFeier, "zugesagt"]]) }],
    newGuests: [],
    message: "Wir freuen uns",
    allergyConsent: false,
    ...overrides,
  };
}

const save = (s: RsvpSubmission, householdId = hA, now = NOW) =>
  saveRsvp(db, { householdId, sessionId: null, deadline: DEADLINE, submission: s, now });

describe("saveRsvp", () => {
  it("speichert die erste Antwort und zählt die Version hoch", async () => {
    expect(await save(submission())).toEqual({ ok: true, version: 1 });
    const view = await loadRsvpView(db, hA);
    expect(view?.version).toBe(1);
    expect(view?.guests[0]).toMatchObject({ diet: "vegan", answers: { [eFeier]: "zugesagt" } });
    expect(view?.message).toBe("Wir freuen uns");
    expect(view?.events.map((e) => e.title)).toEqual(["Feier"]); // Info-Punkt ohne Zusage nicht im Formular
    expect(await save(submission({ version: 1 }))).toEqual({ ok: true, version: 2 });
  });

  it("Versionskonflikt: zweite Speicherung mit alter Version überschreibt nichts", async () => {
    await save(submission());
    expect(await save(submission({ version: 1, message: "Handy 1" }))).toMatchObject({ ok: true, version: 2 });
    const stale = await save(
      submission({
        version: 1,
        message: "Handy 2",
        guests: [{ id: gAnna, diet: "standard", allergies: "", remove: false, answers: new Map([[eFeier, "abgesagt"]]) }],
      }),
    );
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    const view = await loadRsvpView(db, hA);
    expect(view).toMatchObject({ version: 2, message: "Handy 1" });
    expect(view?.guests[0].answers[eFeier]).toBe("zugesagt");
    expect(view?.guests[0].diet).toBe("vegan");
  });

  it("Admin ändert eine Person, während das Gast-Formular offen ist → Konflikt statt Überschreiben", async () => {
    await save(submission());
    const opened = (await loadRsvpView(db, hA))!.version;
    expect(await updateGuest(db, hA, gAnna, { firstName: "Anna", lastName: "", isChild: false, isCompanion: false, diet: "pescetarisch" })).toBe(true);
    const stale = await save(submission({ version: opened }));
    expect(stale).toMatchObject({ ok: false, code: "conflict" });
    expect((await loadRsvpView(db, hA))?.guests[0].diet).toBe("pescetarisch");
    // Nach dem Neuladen klappt das Speichern wieder.
    const fresh = (await loadRsvpView(db, hA))!.version;
    expect(await save(submission({ version: fresh }))).toMatchObject({ ok: true });
  });

  it("Admin-Änderung auch vor der ersten Antwort (Version 0) → Konflikt", async () => {
    expect(await addGuest(db, hA, { firstName: "Carl", lastName: "", isChild: false, isCompanion: false, diet: "standard" })).not.toBeNull();
    expect(await save(submission({ version: 0 }))).toMatchObject({ ok: false, code: "conflict" });
  });

  it("Admin ändert Einladungen/Haushalt → offenes Formular meldet Konflikt", async () => {
    await save(submission());
    const opened = (await loadRsvpView(db, hA))!.version;
    const h = await db.select().from(households).where(eq(households.id, hA)).get();
    const r = await updateHousehold(db, hA, h!.version, {
      displayName: "A", notes: null, canPost: false, canUpload: false, maxCompanions: 0, childrenAllowed: false, eventIds: [eFeier, eInfo],
    });
    expect(r.ok).toBe(true);
    expect(await save(submission({ version: opened }))).toMatchObject({ ok: false, code: "conflict" });
  });

  it("Konflikt auch bei gleichzeitiger ERSTER Antwort (Version 0)", async () => {
    await save(submission());
    expect(await save(submission({ version: 0 }))).toMatchObject({ ok: false, code: "conflict" });
  });

  it("fremder Haushalt: Gast-ID aus Haushalt B wird für Haushalt A abgewiesen", async () => {
    const r = await save(
      submission({
        guests: [
          ...submission().guests,
          { id: gBob, diet: "standard", allergies: "", remove: false, answers: new Map([[eFeier, "abgesagt"]]) },
        ],
      }),
    );
    expect(r).toMatchObject({ ok: false, code: "forbidden" });
    expect(await db.select().from(rsvps)).toHaveLength(0);
    expect(await db.select().from(householdResponses)).toHaveLength(0);
  });

  it("nicht eingeladener Programmpunkt (Brunch für A) wird abgewiesen", async () => {
    const r = await save(
      submission({
        guests: [{ id: gAnna, diet: "standard", allergies: "", remove: false, answers: new Map([[eFeier, "zugesagt"], [eBrunch, "zugesagt"]]) }],
      }),
    );
    expect(r).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("Frist: nach Ablauf wird nichts gespeichert", async () => {
    const r = await save(submission(), hA, new Date(DEADLINE.getTime() + 60_000));
    expect(r).toMatchObject({ ok: false, code: "deadline" });
    expect(await db.select().from(householdResponses)).toHaveLength(0);
  });

  it("legt Begleitung an (added_by_household) und kann sie wieder entfernen", async () => {
    const add = await save(
      submission({
        newGuests: [
          { key: "k1", kind: "companion", firstName: "Jo", lastName: "", diet: "standard", allergies: "", answers: new Map([[eFeier, "zugesagt"]]) },
        ],
      }),
    );
    expect(add.ok).toBe(true);
    const all = await db.select().from(guests).where(eq(guests.householdId, hA));
    const jo = all.find((g) => g.firstName === "Jo")!;
    expect(jo).toMatchObject({ isCompanion: true, addedByHousehold: true });
    expect(await db.select().from(rsvps).where(eq(rsvps.guestId, jo.id))).toHaveLength(1);

    // Zweite Begleitung über das Maximum → abgewiesen, nichts angelegt
    const tooMany = await save(
      submission({
        version: 1,
        guests: [...submission().guests, { id: jo.id, diet: "standard", allergies: "", remove: false, answers: new Map([[eFeier, "zugesagt"]]) }],
        newGuests: [
          { key: "k2", kind: "companion", firstName: "Max", lastName: "", diet: "standard", allergies: "", answers: new Map([[eFeier, "zugesagt"]]) },
        ],
      }),
    );
    expect(tooMany).toMatchObject({ ok: false, code: "validation" });

    const removed = await save(
      submission({ version: 1, guests: [...submission().guests, { id: jo.id, diet: "standard", allergies: "", remove: true, answers: new Map() }] }),
    );
    expect(removed.ok).toBe(true);
    expect(await db.select().from(guests).where(eq(guests.id, jo.id))).toHaveLength(0);
  });

  it("speichert die Einwilligung nur mit Allergien und verlangt sie", async () => {
    const withAllergy = submission({
      guests: [{ id: gAnna, diet: "standard", allergies: "Nüsse", remove: false, answers: new Map([[eFeier, "zugesagt"]]) }],
    });
    expect(await save(withAllergy)).toMatchObject({ ok: false, code: "validation" });
    expect(await save({ ...withAllergy, allergyConsent: true })).toMatchObject({ ok: true });
    const [resp] = await db.select().from(householdResponses).where(eq(householdResponses.householdId, hA));
    expect(resp.allergyConsentAt).toBe(NOW.toISOString());
    const [anna] = await db.select().from(guests).where(eq(guests.id, gAnna));
    expect(anna.allergies).toBe("Nüsse");
  });

  it("räumt Zusagen zu Programmpunkten auf, zu denen der Haushalt nicht mehr eingeladen ist", async () => {
    await db.insert(rsvps).values({ guestId: gAnna, eventId: eBrunch, status: "zugesagt" });
    expect((await save(submission())).ok).toBe(true);
    const rows = await db.select().from(rsvps).where(eq(rsvps.guestId, gAnna));
    expect(rows.map((r) => r.eventId)).toEqual([eFeier]);
  });
});
