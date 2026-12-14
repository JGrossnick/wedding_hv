import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  events,
  guests,
  householdEvents,
  householdResponses,
  households,
  photos,
  rsvps,
} from "@/db/schema";
import {
  getAllergyList,
  getDietDistributionByEvent,
  getGuestList,
  getHouseholdsWithoutResponse,
  getPhotoStorageUsage,
  getRsvpSummaryByEvent,
} from "@/lib/stats/queries";
import { createTestDb, type TestDb } from "./helpers/test-db";

let db: TestDb;
let cleanup: () => void;

const ids = { e: {} as Record<string, number>, h: {} as Record<string, number>, g: {} as Record<string, number> };

async function addHousehold(key: string, displayName: string) {
  const [row] = await db
    .insert(households)
    .values({ displayName, codeHash: `hash-${key}` })
    .returning({ id: households.id });
  ids.h[key] = row.id;
}

async function addGuest(
  key: string,
  household: string,
  data: Partial<typeof guests.$inferInsert> & { firstName: string },
) {
  const [row] = await db
    .insert(guests)
    .values({ householdId: ids.h[household], ...data })
    .returning({ id: guests.id });
  ids.g[key] = row.id;
}

beforeAll(async () => {
  ({ db, cleanup } = await createTestDb());

  for (const [key, title, sortOrder, rsvpEnabled] of [
    ["standesamt", "Standesamt", 1, true],
    ["feier", "Feier", 2, true],
    ["sekt", "Sektempfang", 3, false],
    ["brunch", "Brunch", 4, true],
  ] as const) {
    const [row] = await db
      .insert(events)
      .values({ title, startsAt: `2027-09-18T0${sortOrder}:00:00.000Z`, sortOrder, rsvpEnabled })
      .returning({ id: events.id });
    ids.e[key] = row.id;
  }

  await addHousehold("a", "Familie A");
  await addHousehold("bernd", "Bernd");
  await addHousehold("carla", "Carla ohne Einladung");
  await addHousehold("dora", "Dora");
  await addHousehold("leer", "Leer");

  await db.insert(householdEvents).values([
    { householdId: ids.h.a, eventId: ids.e.standesamt },
    { householdId: ids.h.a, eventId: ids.e.feier },
    { householdId: ids.h.a, eventId: ids.e.sekt },
    { householdId: ids.h.bernd, eventId: ids.e.feier },
    { householdId: ids.h.dora, eventId: ids.e.feier },
    { householdId: ids.h.leer, eventId: ids.e.feier },
  ]);

  await addGuest("petra", "a", { firstName: "Petra", lastName: "A", diet: "vegetarisch", allergies: " Nüsse " });
  await addGuest("lena", "a", { firstName: "Lena", lastName: "A", isChild: true, diet: "kinder", allergies: "   " });
  await addGuest("bernd", "bernd", { firstName: "Bernd", allergies: "Laktose" });
  await addGuest("carla", "carla", { firstName: "Carla", allergies: "Sellerie" });
  await addGuest("dora", "dora", { firstName: "Dora", allergies: "Fisch" });

  await db.insert(rsvps).values([
    { guestId: ids.g.petra, eventId: ids.e.standesamt, status: "zugesagt" },
    { guestId: ids.g.petra, eventId: ids.e.feier, status: "zugesagt" },
    { guestId: ids.g.lena, eventId: ids.e.feier, status: "zugesagt" },
    // Lena: Standesamt ohne Zeile → offen
    { guestId: ids.g.bernd, eventId: ids.e.feier, status: "abgesagt" },
    // verwaiste Zusage: Carla ist nicht eingeladen → darf nirgends zählen
    { guestId: ids.g.carla, eventId: ids.e.feier, status: "zugesagt" },
    // Dora: explizit „offen“
    { guestId: ids.g.dora, eventId: ids.e.feier, status: "offen" },
  ]);
  await db.insert(householdResponses).values([
    { householdId: ids.h.bernd, message: "Leider nicht", submittedAt: "2027-01-01T00:00:00.000Z" },
    // Einwilligung (Art. 9 DSGVO) nur für Familie A – Allergien anderer Haushalte bleiben verborgen.
    { householdId: ids.h.a, allergyConsentAt: "2027-01-02T00:00:00.000Z" },
  ]);
});

afterAll(() => cleanup?.());

describe("getRsvpSummaryByEvent", () => {
  it("zählt Erwachsene und Kinder getrennt, nur eingeladene Kombinationen", async () => {
    const summary = await getRsvpSummaryByEvent(db);
    expect(summary.map((s) => s.title)).toEqual(["Standesamt", "Feier", "Brunch"]);

    const [standesamt, feier, brunch] = summary;
    expect(standesamt.invitedHouseholds).toBe(1);
    expect(standesamt.adults).toEqual({ zugesagt: 1, abgesagt: 0, offen: 0, total: 1 });
    expect(standesamt.children).toEqual({ zugesagt: 0, abgesagt: 0, offen: 1, total: 1 });

    expect(feier.invitedHouseholds).toBe(4);
    expect(feier.adults).toEqual({ zugesagt: 1, abgesagt: 1, offen: 1, total: 3 });
    expect(feier.children).toEqual({ zugesagt: 1, abgesagt: 0, offen: 0, total: 1 });
    expect(feier.all).toEqual({ zugesagt: 2, abgesagt: 1, offen: 1, total: 4 });

    expect(brunch.invitedHouseholds).toBe(0);
    expect(brunch.all.total).toBe(0);
  });
});

describe("getHouseholdsWithoutResponse", () => {
  it("listet offene und teilweise Antworten, ignoriert Haushalte ohne Einladung", async () => {
    const list = await getHouseholdsWithoutResponse(db);
    expect(list.map((h) => [h.displayName, h.state, h.openSlots, h.totalSlots])).toEqual([
      ["Dora", "keine", 1, 1],
      ["Familie A", "teilweise", 1, 4],
      ["Leer", "keine", 0, 0],
    ]);
    expect(list.find((h) => h.displayName === "Familie A")?.guestCount).toBe(2);
  });
});

describe("getDietDistributionByEvent", () => {
  it("zählt nur zugesagte Gäste", async () => {
    const dist = await getDietDistributionByEvent(db);
    const feier = dist.find((d) => d.title === "Feier")!;
    expect(feier.total).toBe(2);
    expect(feier.byDiet).toMatchObject({ vegetarisch: 1, kinder: 1, standard: 0, vegan: 0 });
    expect(dist.find((d) => d.title === "Standesamt")!.byDiet.vegetarisch).toBe(1);
    expect(dist.find((d) => d.title === "Brunch")!.total).toBe(0);
  });
});

describe("getAllergyList", () => {
  it("enthält nur zugesagte Gäste mit nicht-leeren Allergien", async () => {
    const list = await getAllergyList(db);
    // Bernd (abgesagt), Carla (nicht eingeladen), Dora (offen), Lena (nur Leerzeichen) fehlen
    expect(list).toEqual([
      {
        guestId: ids.g.petra,
        householdName: "Familie A",
        firstName: "Petra",
        lastName: "A",
        isChild: false,
        diet: "vegetarisch",
        allergies: "Nüsse",
        events: ["Standesamt", "Feier"],
      },
    ]);
  });
});

describe("getPhotoStorageUsage", () => {
  it("summiert Haupt- und Vorschaudateien je Status", async () => {
    expect((await getPhotoStorageUsage(db)).totalBytes).toBe(0);
    await db.insert(photos).values([
      { blobPathname: "p/1.webp", bytes: 1000, thumbBytes: 100, contentType: "image/webp", uploaderKind: "admin", status: "freigegeben" },
      { blobPathname: "p/2.webp", bytes: 2000, thumbBytes: 200, contentType: "image/webp", uploaderKind: "household", uploaderHouseholdId: ids.h.a },
    ]);
    const usage = await getPhotoStorageUsage(db, 6600);
    expect(usage.photoCount).toBe(2);
    expect(usage.totalBytes).toBe(3300);
    expect(usage.usedRatio).toBe(0.5);
    expect(usage.byStatus.ausstehend).toEqual({ count: 1, bytes: 2200 });
    expect(usage.byStatus.abgelehnt).toEqual({ count: 0, bytes: 0 });
  });
});

describe("getGuestList", () => {
  it("liefert Status je Programmpunkt inkl. „nicht eingeladen“", async () => {
    const list = await getGuestList(db);
    expect(list.events.map((e) => e.title)).toEqual(["Standesamt", "Feier", "Brunch"]);
    const byName = Object.fromEntries(list.rows.map((r) => [r.firstName, r]));
    expect(byName.Lena.statuses).toEqual(["offen", "zugesagt", "nicht eingeladen"]);
    expect(byName.Carla.statuses).toEqual(["nicht eingeladen", "nicht eingeladen", "nicht eingeladen"]);
    expect(byName.Bernd.message).toBe("Leider nicht");
    expect(byName.Petra.allergies).toBe("Nüsse");
    expect(byName.Petra.allergyConsent).toBe(true);
    // Bernd hat keine Einwilligung → Allergie wird nicht ausgegeben
    expect(byName.Bernd.allergies).toBe("");
    expect(byName.Bernd.allergyConsent).toBe(false);
  });
});
