/**
 * Stress-/Randfalltests Zusage (Phase 3): Frist auf der Grenze (Europe/Berlin, Sommerzeit),
 * feindliche Eingaben (riesig, Emojis, HTML, SQL, Nullbytes), manipulierte Formulare,
 * gleichzeitige Speicherungen.
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { events, guests, householdEvents, householdResponses, households, rsvps } from "@/db/schema";
import { resolveSettings } from "@/db/settings-keys";
import type { Db } from "@/lib/dal-core";
import { deadlineLocalToDate, isoToZonedLocal, toZonedOffsetIso, zonedLocalToDate } from "@/lib/datetime";
import { parseRsvpForm } from "@/lib/rsvp/form";
import { isAfterDeadline } from "@/lib/rsvp/rules";
import { loadRsvpView, saveRsvp } from "@/lib/rsvp/store";
import { MESSAGE_MAX, type RsvpSubmission } from "@/lib/rsvp/types";
import { createTestDb } from "./helpers/test-db";

// ---------------------------------------------------------------------------
// Frist (Logik-Regel 3) – reine Zeitlogik
// ---------------------------------------------------------------------------
describe("Frist auf der Grenze (Europe/Berlin)", () => {
  it("Standard-Frist (Sommerzeit, +02:00): bis 23:59:59.000 Ortszeit erlaubt, 1 ms später nicht", () => {
    const deadline = new Date(resolveSettings([]).settings.rsvp_deadline);
    expect(deadline.toISOString()).toBe("2027-07-31T21:59:59.000Z");
    expect(isAfterDeadline(deadline, new Date("2027-07-31T21:59:59.000Z"))).toBe(false);
    expect(isAfterDeadline(deadline, new Date("2027-07-31T21:59:59.001Z"))).toBe(true);
    // 23:30 UTC wäre in Berlin schon der 1. August
    expect(isAfterDeadline(deadline, new Date("2027-07-31T23:30:00.000Z"))).toBe(true);
  });

  it("Winterzeit (+01:00) wird korrekt umgerechnet", () => {
    const deadline = new Date(resolveSettings([{ key: "rsvp_deadline", value: "2027-12-01T00:00:00+01:00" }]).settings.rsvp_deadline);
    expect(deadline.toISOString()).toBe("2027-11-30T23:00:00.000Z");
    expect(isAfterDeadline(deadline, new Date("2027-11-30T22:59:59.999Z"))).toBe(false);
    expect(isAfterDeadline(deadline, new Date("2027-11-30T23:00:00.001Z"))).toBe(true);
  });

  it("Admin-Eingabe an Tagen der Zeitumstellung (März/Oktober)", () => {
    // Vor/nach der Umstellung am 28.03.2027 (02:00 → 03:00)
    expect(zonedLocalToDate("2027-03-28T01:59")!.toISOString()).toBe("2027-03-28T00:59:00.000Z");
    expect(zonedLocalToDate("2027-03-28T03:00")!.toISOString()).toBe("2027-03-28T01:00:00.000Z");
    // Nicht existierende Ortszeit 02:30 → wird auf die gültige Zeit danach (03:30) gelegt, nie früher
    expect(zonedLocalToDate("2027-03-28T02:30")!.toISOString()).toBe("2027-03-28T01:30:00.000Z");
    // Doppelte Stunde am 31.10.2027: Offsets stimmen, Round-Trip bleibt stabil
    for (const local of ["2027-10-31T01:59", "2027-10-31T03:00", "2027-10-31T12:00"]) {
      expect(isoToZonedLocal(zonedLocalToDate(local)!.toISOString())).toBe(local);
    }
    expect(toZonedOffsetIso(zonedLocalToDate("2027-10-31T12:00")!)).toBe("2027-10-31T12:00:00+01:00");
  });

  it("ungültige Kalendertage werden abgelehnt (nicht still in den Folgemonat verschoben)", () => {
    expect(zonedLocalToDate("2027-02-31T10:00")).toBeNull();
    expect(zonedLocalToDate("2027-04-31T10:00")).toBeNull();
    expect(zonedLocalToDate("2028-02-29T10:00")).not.toBeNull(); // Schaltjahr
    expect(zonedLocalToDate("2027-02-29T10:00")).toBeNull();
  });

  it("Frist aus dem Admin-Formular (Minutengenauigkeit) gilt bis zum Ende der Minute", () => {
    // Formular zeigt „23:59“; nach erneutem Speichern darf die Frist nicht 59 s früher enden.
    const d = deadlineLocalToDate("2027-07-31T23:59")!;
    expect(toZonedOffsetIso(d)).toBe("2027-07-31T23:59:59+02:00");
    expect(isoToZonedLocal(d.toISOString())).toBe("2027-07-31T23:59"); // Round-Trip stabil
    expect(isAfterDeadline(d, new Date("2027-07-31T21:59:30.000Z"))).toBe(false);
    // Mit Sekunden bleibt die Angabe exakt
    expect(toZonedOffsetIso(deadlineLocalToDate("2027-07-31T23:59:10")!)).toBe("2027-07-31T23:59:10+02:00");
    expect(deadlineLocalToDate("31.07.2027")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Formular-Parser: feindliche Eingaben
// ---------------------------------------------------------------------------
function form(entries: [string, string | Blob][]): FormData {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

describe("parseRsvpForm – feindliche Eingaben", () => {
  const base: [string, string][] = [
    ["version", "0"],
    ["g.1.diet", "standard"],
    ["g.1.allergies", ""],
    ["g.1.e.5", "zugesagt"],
  ];

  it("10.000 Zeichen in Nachricht, Allergien und Namen → Feldfehler statt Absturz", () => {
    const huge = "x".repeat(10_000);
    const r = parseRsvpForm(
      form([...base, ["message", huge], ["g.1.allergies", huge], ["n.ab.kind", "companion"], ["n.ab.first", huge], ["n.ab.diet", "standard"], ["n.ab.e.5", "zugesagt"]]),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.fieldErrors).sort()).toEqual(["g.1.allergies", "message", "n.ab.first"]);
  });

  it("Nachricht genau an der Grenze ist erlaubt, ein Zeichen mehr nicht", () => {
    expect(parseRsvpForm(form([...base, ["message", "ä".repeat(MESSAGE_MAX)]])).ok).toBe(true);
    expect(parseRsvpForm(form([...base, ["message", "ä".repeat(MESSAGE_MAX + 1)]])).ok).toBe(false);
  });

  it("leere Pflichtfelder (Vorname neuer Person, fehlende Antwort) → Feldfehler", () => {
    const r = parseRsvpForm(form([...base, ["n.ab.kind", "child"], ["n.ab.first", "   "], ["n.ab.e.5", "vielleicht"]]));
    expect(r.ok).toBe(false);
    // fehlender Essenswunsch (manipuliertes Formular) wird ebenfalls gemeldet
    if (!r.ok) expect(Object.keys(r.fieldErrors).sort()).toEqual(["n.ab.diet", "n.ab.e.5", "n.ab.first"]);
  });

  it("zu viele Felder bzw. neue Personen → Formular ungültig (kein Speicher-/CPU-Missbrauch)", () => {
    const many: [string, string][] = Array.from({ length: 700 }, (_, i) => [`x${i}`, "1"]);
    expect(parseRsvpForm(form([...base, ...many]))).toMatchObject({ ok: false, message: expect.stringContaining("Formular") });
    const people: [string, string][] = Array.from({ length: 31 }, (_, i) => [`n.p${i}.kind`, "companion"]);
    expect(parseRsvpForm(form([...base, ...people])).ok).toBe(false);
  });

  it("manipulierte Feldnamen, Arten und Versionen → abgewiesen", () => {
    for (const extra of [
      ["g.-1.diet", "standard"],
      ["g.abc.diet", "standard"],
      ["n.<script>.kind", "companion"],
      ["n.ab.kind", "admin"],
      ["g.1.e.0", "zugesagt"],
    ] as [string, string][]) {
      expect(parseRsvpForm(form([...base, extra])).ok, extra[0]).toBe(false);
    }
    expect(parseRsvpForm(form([["version", "-1"], ...base.slice(1)])).ok).toBe(false);
    expect(parseRsvpForm(form([["version", "1e9"], ...base.slice(1)])).ok).toBe(false);
    expect(parseRsvpForm(form([["g.1.diet", "standard"]])).ok).toBe(false); // ohne Version
  });

  it("Dateien statt Text werden ignoriert; unbekannte Felder ebenso", () => {
    const r = parseRsvpForm(form([...base, ["message", new Blob(["<b>x</b>"])], ["householdId", "999"], ["guestId", "2"]]));
    expect(r).toMatchObject({ ok: true, data: { message: "" } });
  });
});

// ---------------------------------------------------------------------------
// Speichern gegen echte Temp-DB
// ---------------------------------------------------------------------------
let db: Db;
let cleanup: () => void;
const DEADLINE = new Date("2027-07-31T21:59:59.000Z");
const NOW = new Date("2027-06-01T10:00:00.000Z");
let eFeier: number;
let hIds: number[] = [];
let gIds: number[] = [];

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());

beforeEach(async () => {
  await db.delete(households);
  await db.delete(events);
  [{ id: eFeier }] = await db.insert(events).values([{ title: "Feier", startsAt: "2027-09-18T12:00:00.000Z" }]).returning({ id: events.id });
  const hs = await db
    .insert(households)
    .values(Array.from({ length: 20 }, (_, i) => ({ displayName: `H${i}`, codeHash: `hash-${i}`, maxCompanions: 1 })))
    .returning({ id: households.id });
  hIds = hs.map((h) => h.id);
  await db.insert(householdEvents).values(hIds.map((householdId) => ({ householdId, eventId: eFeier })));
  const gs = await db
    .insert(guests)
    .values(hIds.map((householdId, i) => ({ householdId, firstName: `Gast${i}` })))
    .returning({ id: guests.id });
  gIds = gs.map((g) => g.id);
});

function submissionFor(i: number, overrides: Partial<RsvpSubmission> = {}): RsvpSubmission {
  return {
    version: 0,
    guests: [{ id: gIds[i], diet: "standard", allergies: "", remove: false, answers: new Map([[eFeier, "zugesagt"]]) }],
    newGuests: [],
    message: "",
    allergyConsent: false,
    ...overrides,
  };
}
const save = (i: number, s: RsvpSubmission, now = NOW) =>
  saveRsvp(db, { householdId: hIds[i], sessionId: null, deadline: DEADLINE, submission: s, now });

describe("saveRsvp – Inhalte werden unverändert und sicher gespeichert", () => {
  it("Emojis, HTML/Script, SQL-artige Strings, Nullbytes, Umlaute: Formular → DB → Anzeige ohne Fehler", async () => {
    const nasty: [string, string][] = [
      ["Wir freuen uns 💍👰🏽‍♀️🤵🏻 – Grüße aus Köln! 🇩🇪", "Wir freuen uns 💍👰🏽‍♀️🤵🏻 – Grüße aus Köln! 🇩🇪"],
      ["<script>alert('x')</script><img src=x onerror=alert(1)>", "<script>alert('x')</script><img src=x onerror=alert(1)>"],
      ["Robert'); DROP TABLE guests;-- ' OR '1'='1", "Robert'); DROP TABLE guests;-- ' OR '1'='1"],
      // Nullbytes schnitten den Text vorher in SQLite ab („Null“) – jetzt werden sie entfernt.
      ["Null\u0000Byte\u0000mitten", "NullBytemitten"],
      ["  Zeile 1\nZeile 2\n\n\tEingerückt  ", "Zeile 1\nZeile 2\n\n\tEingerückt"],
    ];
    for (const [n, [input, stored]] of nasty.entries()) {
      const parsed = parseRsvpForm(
        form([
          ["version", String(n)],
          [`g.${gIds[0]}.diet`, "vegan"],
          [`g.${gIds[0]}.allergies`, input.slice(0, 300)],
          [`g.${gIds[0]}.e.${eFeier}`, "zugesagt"],
          ["message", input],
          ["allergyConsent", "on"],
        ]),
      );
      expect(parsed.ok, input).toBe(true);
      if (!parsed.ok) continue;
      expect(await save(0, parsed.data), input).toMatchObject({ ok: true });
      const view = await loadRsvpView(db, hIds[0]);
      expect(view?.message, input).toBe(stored);
      expect(view?.guests[0].allergies, input).toBe(stored);
    }
    // Tabelle existiert natürlich noch
    expect((await db.select().from(guests)).length).toBeGreaterThanOrEqual(20);
  });

  it("neue Begleitperson mit Emoji-/HTML-Namen wird gespeichert, nicht interpretiert", async () => {
    const r = await save(
      0,
      submissionFor(0, {
        newGuests: [
          { key: "k1", kind: "companion", firstName: "<b>Zoë</b> 🎉", lastName: "O'Brien", diet: "standard", allergies: "", answers: new Map([[eFeier, "zugesagt"]]) },
        ],
      }),
    );
    expect(r.ok).toBe(true);
    const names = (await db.select().from(guests).where(eq(guests.householdId, hIds[0]))).map((g) => g.firstName);
    expect(names).toContain("<b>Zoë</b> 🎉");
  });
});

describe("saveRsvp – Missbrauch", () => {
  it("fremde guest_id + fremde event_id eingeschmuggelt → nichts gespeichert", async () => {
    const [{ id: eFremd }] = await db.insert(events).values({ title: "Geheim", startsAt: "2027-09-19T08:00:00.000Z" }).returning({ id: events.id });
    const foreign = await save(
      0,
      submissionFor(0, {
        guests: [
          ...submissionFor(0).guests,
          { id: gIds[1], diet: "standard", allergies: "", remove: false, answers: new Map([[eFeier, "abgesagt"]]) },
        ],
      }),
    );
    expect(foreign).toMatchObject({ ok: false, code: "forbidden" });
    const notInvited = await save(
      0,
      submissionFor(0, {
        guests: [{ id: gIds[0], diet: "standard", allergies: "", remove: false, answers: new Map([[eFeier, "zugesagt"], [eFremd, "zugesagt"]]) }],
      }),
    );
    expect(notInvited).toMatchObject({ ok: false, code: "forbidden" });
    // Fremde Person entfernen wollen
    const removeForeign = await save(
      0,
      submissionFor(0, { guests: [...submissionFor(0).guests, { id: gIds[1], diet: "standard", allergies: "", remove: true, answers: new Map() }] }),
    );
    expect(removeForeign).toMatchObject({ ok: false, code: "forbidden" });
    expect(await db.select().from(rsvps)).toHaveLength(0);
    expect(await db.select().from(householdResponses)).toHaveLength(0);
    expect(await db.select().from(guests).where(eq(guests.id, gIds[1]))).toHaveLength(1);
  });

  it("mehr Begleitungen als erlaubt (2 auf einmal bei max. 1) und Kind ohne Erlaubnis → abgewiesen", async () => {
    const companion = (key: string) => ({
      key,
      kind: "companion" as const,
      firstName: key,
      lastName: "",
      diet: "standard" as const,
      allergies: "",
      answers: new Map([[eFeier, "zugesagt" as const]]),
    });
    expect(await save(0, submissionFor(0, { newGuests: [companion("a"), companion("b")] }))).toMatchObject({ ok: false, code: "validation" });
    expect(await save(0, submissionFor(0, { newGuests: [{ ...companion("c"), kind: "child" }] }))).toMatchObject({
      ok: false,
      code: "validation",
    });
    expect(await db.select().from(guests).where(eq(guests.householdId, hIds[0]))).toHaveLength(1);
  });

  it("nach der Frist: auch mit gültiger Version und korrekten Daten abgelehnt; genau auf der Frist erlaubt", async () => {
    expect(await save(0, submissionFor(0), new Date(DEADLINE.getTime() + 1))).toMatchObject({ ok: false, code: "deadline" });
    expect(await db.select().from(householdResponses)).toHaveLength(0);
    expect(await save(0, submissionFor(0), DEADLINE)).toMatchObject({ ok: true });
  });
});

describe("saveRsvp – Gleichzeitigkeit", () => {
  it("doppelte Absendung (gleiche Version, parallel): genau eine gewinnt, Rest Konflikt – kein Fehler", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => save(0, submissionFor(0))));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.code === "conflict")).toHaveLength(4);
    expect((await loadRsvpView(db, hIds[0]))?.version).toBe(1);
  });

  it("20 Haushalte speichern gleichzeitig → alle erfolgreich, keine verlorenen Antworten", async () => {
    const results = await Promise.all(hIds.map((_, i) => save(i, submissionFor(i))));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await db.select().from(rsvps)).toHaveLength(20);
  });
});
