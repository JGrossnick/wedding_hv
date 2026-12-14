import { describe, expect, it } from "vitest";
import { parseRsvpForm } from "@/lib/rsvp/form";
import { RSVP_MESSAGES, evaluateRsvp, isAfterDeadline } from "@/lib/rsvp/rules";
import type { HouseholdRsvpContext, RsvpSubmission } from "@/lib/rsvp/types";

const DEADLINE = new Date("2027-07-31T21:59:59.000Z");
const BEFORE = new Date("2027-07-01T10:00:00.000Z");

function ctx(overrides: Partial<HouseholdRsvpContext> = {}): HouseholdRsvpContext {
  return {
    householdId: 1,
    maxCompanions: 1,
    childrenAllowed: false,
    deadline: DEADLINE,
    currentVersion: 3,
    currentConsentAt: null,
    guests: [
      { id: 10, householdId: 1, firstName: "Anna", lastName: "M", isChild: false, isCompanion: false, addedByHousehold: false },
    ],
    rsvpEventIds: [100, 101],
    invitedEventIds: [100, 101, 102],
    ...overrides,
  };
}

function answers(entries: [number, "zugesagt" | "abgesagt"][]) {
  return new Map(entries);
}

function sub(overrides: Partial<RsvpSubmission> = {}): RsvpSubmission {
  return {
    version: 3,
    guests: [
      { id: 10, diet: "standard", allergies: "", remove: false, answers: answers([[100, "zugesagt"], [101, "abgesagt"]]) },
    ],
    newGuests: [],
    message: "",
    allergyConsent: false,
    ...overrides,
  };
}

const companion = (key: string) => ({
  key,
  kind: "companion" as const,
  firstName: "Jonas",
  lastName: "",
  diet: "vegan" as const,
  allergies: "",
  answers: answers([[100, "zugesagt"], [101, "zugesagt"]]),
});

describe("evaluateRsvp – Erfolg", () => {
  it("liefert einen Plan mit allen Antworten", () => {
    const r = evaluateRsvp(ctx(), sub({ message: "  Hallo!  " }), BEFORE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.answers).toHaveLength(2);
    expect(r.plan.message).toBe("Hallo!");
    expect(r.plan.allergyConsentAt).toBeNull();
    expect(r.plan.updates[0]).toEqual({ id: 10, diet: "standard", allergies: null });
  });
});

describe("Logik-Regel 3 – Frist", () => {
  it("lehnt nach der Frist ab (auch wenn sonst alles stimmt)", () => {
    const r = evaluateRsvp(ctx(), sub(), new Date(DEADLINE.getTime() + 1000));
    expect(r).toMatchObject({ ok: false, code: "deadline", message: RSVP_MESSAGES.deadline });
  });
  it("erlaubt bis genau zur Frist", () => {
    expect(evaluateRsvp(ctx(), sub(), DEADLINE).ok).toBe(true);
    expect(isAfterDeadline(DEADLINE, DEADLINE)).toBe(false);
  });
});

describe("Logik-Regel 6 – Versionsprüfung", () => {
  it("meldet einen Konflikt bei veralteter Version", () => {
    expect(evaluateRsvp(ctx({ currentVersion: 4 }), sub({ version: 3 }), BEFORE)).toMatchObject({ ok: false, code: "conflict" });
  });
  it("erste Antwort: Version 0", () => {
    expect(evaluateRsvp(ctx({ currentVersion: 0 }), sub({ version: 0 }), BEFORE).ok).toBe(true);
  });
  it("fehlt eine (inzwischen ergänzte) Person im Formular → Konflikt, neu laden", () => {
    const c = ctx({
      guests: [
        ...ctx().guests,
        { id: 11, householdId: 1, firstName: "Neu", lastName: "", isChild: false, isCompanion: false, addedByHousehold: false },
      ],
    });
    expect(evaluateRsvp(c, sub(), BEFORE)).toMatchObject({ ok: false, code: "conflict" });
  });
});

describe("Logik-Regel 2 – nur eigener Haushalt, nur eingeladene Programmpunkte", () => {
  it("lehnt Personen eines fremden Haushalts ab", () => {
    const s = sub({
      guests: [
        ...sub().guests,
        { id: 99, diet: "standard", allergies: "", remove: false, answers: answers([[100, "zugesagt"], [101, "zugesagt"]]) },
      ],
    });
    expect(evaluateRsvp(ctx(), s, BEFORE)).toMatchObject({ ok: false, code: "forbidden" });
  });
  it("lehnt Antworten zu nicht eingeladenen Programmpunkten ab", () => {
    const s = sub({
      guests: [{ id: 10, diet: "standard", allergies: "", remove: false, answers: answers([[100, "zugesagt"], [101, "zugesagt"], [555, "zugesagt"]]) }],
    });
    expect(evaluateRsvp(ctx(), s, BEFORE)).toMatchObject({ ok: false, code: "forbidden" });
  });
  it("lehnt Antworten zu eingeladenen Info-Punkten ohne Zusage ab", () => {
    const s = sub({
      guests: [{ id: 10, diet: "standard", allergies: "", remove: false, answers: answers([[100, "zugesagt"], [101, "zugesagt"], [102, "zugesagt"]]) }],
    });
    expect(evaluateRsvp(ctx(), s, BEFORE)).toMatchObject({ ok: false, code: "forbidden" });
  });
  it("vom Admin angelegte Personen können nicht gelöscht werden", () => {
    const s = sub({ guests: [{ id: 10, diet: "standard", allergies: "", remove: true, answers: new Map() }] });
    expect(evaluateRsvp(ctx(), s, BEFORE)).toMatchObject({ ok: false, code: "forbidden" });
  });
  it("vom Haushalt angelegte Begleitung darf gelöscht werden", () => {
    const c = ctx({
      guests: [
        ...ctx().guests,
        { id: 12, householdId: 1, firstName: "Jo", lastName: "", isChild: false, isCompanion: true, addedByHousehold: true },
      ],
    });
    const s = sub({ guests: [...sub().guests, { id: 12, diet: "standard", allergies: "", remove: true, answers: new Map() }] });
    const r = evaluateRsvp(c, s, BEFORE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.removals).toEqual([12]);
  });
  it("Namen nur bei selbst angelegten Personen änderbar", () => {
    const s = sub({
      guests: [{ ...sub().guests[0], firstName: "Gehackt", lastName: "X" }],
    });
    const r = evaluateRsvp(ctx(), s, BEFORE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.updates[0].firstName).toBeUndefined();
  });
});

describe("Logik-Regel 4 – Begleitpersonen und Kinder", () => {
  it("erlaubt Begleitung bis zum Maximum", () => {
    const r = evaluateRsvp(ctx(), sub({ newGuests: [companion("a")] }), BEFORE);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.inserts).toHaveLength(1);
  });
  it("lehnt mehr Begleitpersonen als erlaubt ab", () => {
    const r = evaluateRsvp(ctx(), sub({ newGuests: [companion("a"), companion("b")] }), BEFORE);
    expect(r).toMatchObject({ ok: false, code: "validation" });
    if (!r.ok) expect(r.fieldErrors?.companions).toMatch(/höchstens 1 Begleitperson/);
  });
  it("zählt vorhandene Begleitpersonen mit", () => {
    const c = ctx({
      guests: [
        ...ctx().guests,
        { id: 12, householdId: 1, firstName: "Jo", lastName: "", isChild: false, isCompanion: true, addedByHousehold: false },
      ],
    });
    const s = sub({
      guests: [...sub().guests, { id: 12, diet: "standard", allergies: "", remove: false, answers: answers([[100, "zugesagt"], [101, "zugesagt"]]) }],
      newGuests: [companion("a")],
    });
    expect(evaluateRsvp(c, s, BEFORE)).toMatchObject({ ok: false, code: "validation" });
  });
  it("max_companions = 0 → keine Begleitung", () => {
    const r = evaluateRsvp(ctx({ maxCompanions: 0 }), sub({ newGuests: [companion("a")] }), BEFORE);
    expect(r).toMatchObject({ ok: false, code: "validation" });
  });
  it("Kinder nur, wenn erlaubt", () => {
    const child = { ...companion("k"), kind: "child" as const, firstName: "Lena" };
    expect(evaluateRsvp(ctx({ childrenAllowed: false }), sub({ newGuests: [child] }), BEFORE)).toMatchObject({
      ok: false,
      code: "validation",
      fieldErrors: { children: expect.any(String) },
    });
    expect(evaluateRsvp(ctx({ childrenAllowed: true }), sub({ newGuests: [child] }), BEFORE).ok).toBe(true);
  });
});

describe("Vollständigkeit und Einwilligung", () => {
  it("verlangt eine Antwort pro Person und Programmpunkt", () => {
    const s = sub({ guests: [{ ...sub().guests[0], answers: answers([[100, "zugesagt"]]) }] });
    const r = evaluateRsvp(ctx(), s, BEFORE);
    expect(r).toMatchObject({ ok: false, code: "validation" });
    if (!r.ok) expect(Object.keys(r.fieldErrors ?? {})).toEqual(["g.10.e.101"]);
  });
  it("Allergie ohne Einwilligung → Fehler am Einwilligungsfeld", () => {
    const s = sub({ guests: [{ ...sub().guests[0], allergies: "Nüsse" }] });
    const r = evaluateRsvp(ctx(), s, BEFORE);
    expect(r).toMatchObject({ ok: false, code: "validation", fieldErrors: { allergyConsent: expect.any(String) } });
  });
  it("Allergie einer Begleitperson braucht ebenfalls die Einwilligung des Haushalts", () => {
    const r = evaluateRsvp(ctx(), sub({ newGuests: [{ ...companion("a"), allergies: "Laktose" }] }), BEFORE);
    expect(r).toMatchObject({ ok: false, code: "validation" });
  });
  it("mit Einwilligung wird der Zeitpunkt gespeichert", () => {
    const s = sub({ guests: [{ ...sub().guests[0], allergies: "Nüsse" }], allergyConsent: true });
    const r = evaluateRsvp(ctx(), s, BEFORE);
    expect(r.ok && r.plan.allergyConsentAt).toBe(BEFORE.toISOString());
  });
  it("ohne Allergien wird keine Einwilligung gespeichert", () => {
    const r = evaluateRsvp(ctx(), sub({ allergyConsent: true }), BEFORE);
    expect(r.ok && r.plan.allergyConsentAt).toBeNull();
  });
});

describe("parseRsvpForm", () => {
  function fd(entries: Record<string, string>) {
    const f = new FormData();
    for (const [k, v] of Object.entries(entries)) f.set(k, v);
    return f;
  }

  it("liest bestehende und neue Personen", () => {
    const r = parseRsvpForm(
      fd({
        version: "2",
        "g.10.diet": "vegan",
        "g.10.allergies": " Nüsse ",
        "g.10.e.100": "zugesagt",
        "n.abc1.kind": "companion",
        "n.abc1.first": "Jonas",
        "n.abc1.last": "",
        "n.abc1.diet": "standard",
        "n.abc1.allergies": "",
        "n.abc1.e.100": "abgesagt",
        message: "Hallo",
        allergyConsent: "on",
        unbekannt: "wird ignoriert",
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.version).toBe(2);
    expect(r.data.guests[0]).toMatchObject({ id: 10, diet: "vegan", allergies: "Nüsse", remove: false });
    expect(r.data.guests[0].answers.get(100)).toBe("zugesagt");
    expect(r.data.newGuests[0]).toMatchObject({ key: "abc1", kind: "companion", firstName: "Jonas" });
    expect(r.data.allergyConsent).toBe(true);
  });

  it("deutsche Fehlermeldungen pro Feld", () => {
    const r = parseRsvpForm(
      fd({ version: "1", "g.10.diet": "fleischlos", "g.10.e.100": "vielleicht", "n.x.kind": "child", "n.x.first": " " }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.fieldErrors["g.10.diet"]).toMatch(/Essenswunsch/);
    expect(r.fieldErrors["g.10.e.100"]).toMatch(/Ich komme/);
    expect(r.fieldErrors["n.x.first"]).toMatch(/Vornamen/);
  });

  it("lehnt manipulierte Feldnamen und fehlende Version ab", () => {
    expect(parseRsvpForm(fd({ "g.10.diet": "vegan" })).ok).toBe(false);
    expect(parseRsvpForm(fd({ version: "1", "g.abc.diet": "vegan" })).ok).toBe(false);
    expect(parseRsvpForm(fd({ version: "1", "n.EVIL!.kind": "companion" })).ok).toBe(false);
    expect(parseRsvpForm(fd({ version: "1", "n.k.kind": "admin" })).ok).toBe(false);
  });

  it("begrenzt Länge von Allergien und Nachricht", () => {
    const r = parseRsvpForm(fd({ version: "1", "g.10.allergies": "x".repeat(301), message: "y".repeat(2001) }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.fieldErrors["g.10.allergies"]).toBeDefined();
      expect(r.fieldErrors.message).toBeDefined();
    }
  });
});
