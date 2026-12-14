import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  admins,
  auditLog,
  events,
  guests,
  householdEvents,
  householdResponses,
  households,
  loginAttempts,
  pages,
  photos,
  posts,
  rsvps,
  sessions,
  settings,
} from "@/db/schema";
import { buildBackup, buildHouseholdExport } from "@/lib/stats/backup";
import { allergyKey, getAnonymousCatering, getCateringPersons, splitAllergies } from "@/lib/stats/catering";
import { CSV_BOM, cateringAnonymousToCsv, cateringNamedToCsv } from "@/lib/stats/csv";
import {
  getLoginBrakeStatus,
  getRecentAuditEntries,
  getResponseProgress,
  maxInSlidingWindow,
} from "@/lib/stats/dashboard";
import { EXPORTS, exportFilename, isExportKind } from "@/lib/stats/exports";
import { getAllergyList, getGuestList } from "@/lib/stats/queries";
import { createTestDb, type TestDb } from "./helpers/test-db";

let db: TestDb;
let cleanup: () => void;
const id = { e: {} as Record<string, number>, h: {} as Record<string, number>, g: {} as Record<string, number>, admin: 0 };

async function household(key: string, displayName: string, invitedTo: string[], consent: boolean | null) {
  const [row] = await db
    .insert(households)
    .values({ displayName, codeHash: `geheimer-hash-${key}`, encryptedCode: `geheim-enc-${key}`, codeHint: "01" })
    .returning({ id: households.id });
  id.h[key] = row.id;
  if (invitedTo.length) {
    await db.insert(householdEvents).values(invitedTo.map((e) => ({ householdId: row.id, eventId: id.e[e] })));
  }
  if (consent !== null) {
    await db.insert(householdResponses).values({
      householdId: row.id,
      submittedAt: "2027-01-01T00:00:00.000Z",
      allergyConsentAt: consent ? "2027-01-01T00:00:00.000Z" : null,
      message: `Nachricht von ${displayName}`,
    });
  }
}

async function guest(key: string, h: string, data: Partial<typeof guests.$inferInsert> & { firstName: string }, rsvp: Record<string, "zugesagt" | "abgesagt" | "offen"> = {}) {
  const [row] = await db.insert(guests).values({ householdId: id.h[h], lastName: "X", ...data }).returning({ id: guests.id });
  id.g[key] = row.id;
  const entries = Object.entries(rsvp);
  if (entries.length) await db.insert(rsvps).values(entries.map(([e, status]) => ({ guestId: row.id, eventId: id.e[e], status })));
}

beforeAll(async () => {
  ({ db, cleanup } = await createTestDb());
  for (const [key, title, sortOrder, rsvpEnabled] of [
    ["feier", "Feier", 1, true],
    ["brunch", "Brunch", 2, true],
    ["sekt", "Sektempfang", 3, false],
  ] as const) {
    const [row] = await db
      .insert(events)
      .values({ title, startsAt: `2027-09-18T1${sortOrder}:00:00.000Z`, sortOrder, rsvpEnabled })
      .returning({ id: events.id });
    id.e[key] = row.id;
  }

  // Familie mit Einwilligung: Erwachsene + Kind, alle zugesagt
  await household("fam", "Familie Mit", ["feier", "brunch"], true);
  await guest("anna", "fam", { firstName: "Anna", diet: "vegetarisch", allergies: "Nüsse, Laktose" }, { feier: "zugesagt", brunch: "abgesagt" });
  await guest("kind", "fam", { firstName: "Kai", isChild: true, diet: "kinder", allergies: "nüsse" }, { feier: "zugesagt", brunch: "zugesagt" });
  // Zugesagt, Allergie eingetragen, aber KEINE Einwilligung → Allergie nie sichtbar
  await household("ohne", "Ohne Einwilligung", ["feier"], false);
  await guest("otto", "ohne", { firstName: "Otto", allergies: "Sellerie" }, { feier: "zugesagt" });
  // Abgesagt mit Einwilligung → nicht im Catering
  await household("ab", "Absager", ["feier"], true);
  await guest("berta", "ab", { firstName: "Berta", diet: "vegan", allergies: "Soja" }, { feier: "abgesagt" });
  // Noch keine Antwort
  await household("still", "Noch Still", ["feier"], null);
  await guest("sven", "still", { firstName: "Sven" });

  const [a] = await db.insert(admins).values({ name: "Viviane", passwordHash: "scrypt$geheimer-passwort-hash" }).returning({ id: admins.id });
  id.admin = a.id;
  await db.insert(sessions).values([
    { id: "sitzung-admin-hash", subjectKind: "admin", adminId: a.id, expiresAt: "2099-01-01T00:00:00.000Z" },
    { id: "sitzung-gast-hash", subjectKind: "household", householdId: id.h.fam, expiresAt: "2099-01-01T00:00:00.000Z", userAgent: "Testbrowser" },
  ]);
  await db.insert(loginAttempts).values({ ipHash: "ip-hash-geheim", scope: "guest", success: false });
  await db.insert(pages).values({ slug: "home", title: "Willkommen", bodyMd: "Hallo" });
  await db.insert(settings).values({ key: "site_title", value: "Unsere Hochzeit" });
  await db.insert(photos).values({
    blobPathname: "photos/aaaaaaaa.webp",
    bytes: 10,
    contentType: "image/webp",
    uploaderKind: "household",
    uploaderHouseholdId: id.h.fam,
    caption: "Familienfoto",
  });
  await db.insert(posts).values({ title: "Gruß", slug: "gruss", authorKind: "household", authorHouseholdId: id.h.fam });
  await db.insert(auditLog).values([
    { actor: `admin:${a.id}`, action: "admin.login", entity: "admin", entityId: String(a.id), createdAt: "2027-01-01T10:00:00.000Z" },
    { actor: `admin:${a.id}`, action: "code.regenerate", entity: "household", entityId: String(id.h.fam), createdAt: "2027-01-01T11:00:00.000Z" },
    { actor: "admin:999", action: "unbekannt.aktion", createdAt: "2027-01-01T12:00:00.000Z" },
  ]);
});

afterAll(() => cleanup?.());

describe("Einwilligungsfilter (Art. 9 DSGVO)", () => {
  it("Allergienliste enthält nur Zugesagte mit Einwilligung", async () => {
    const list = await getAllergyList(db);
    expect(list.map((a) => [a.firstName, a.allergies, a.events])).toEqual([
      ["Anna", "Nüsse, Laktose", ["Feier"]],
      ["Kai", "nüsse", ["Feier", "Brunch"]],
    ]);
  });

  it("Gästeliste blendet Allergien ohne Einwilligung aus", async () => {
    const list = await getGuestList(db);
    const byName = Object.fromEntries(list.rows.map((r) => [r.firstName, r]));
    expect(byName.Otto.allergies).toBe("");
    expect(byName.Otto.allergyConsent).toBe(false);
    expect(byName.Berta.allergies).toBe("Soja");
  });
});

describe("Catering-Exporte", () => {
  it("namentlich: nur Zugesagte, je Programmpunkt, Kind-Kennzeichen, Allergien nur mit Einwilligung", async () => {
    const persons = await getCateringPersons(db);
    expect(persons.map((p) => [p.eventTitle, p.firstName, p.isChild, p.allergies])).toEqual([
      ["Feier", "Anna", false, "Nüsse, Laktose"],
      ["Feier", "Kai", true, "nüsse"],
      ["Feier", "Otto", false, ""],
      ["Brunch", "Kai", true, "nüsse"],
    ]);
    const csv = cateringNamedToCsv(persons);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines[0]).toBe("Programmpunkt;Haushalt;Vorname;Nachname;Kind;Essen;Allergien/Unverträglichkeiten");
    expect(lines[2]).toBe("Feier;Familie Mit;Kai;X;ja;Kindermenü;nüsse");
    expect(csv).not.toContain("Sellerie");
    expect(csv).not.toContain("Berta");
    expect(csv).not.toContain("Sven");
  });

  it("anonym: Anzahlen je Essen und gruppierter Allergie, Erwachsene/Kinder getrennt, ohne Namen", async () => {
    const summary = await getAnonymousCatering(db);
    expect(summary.map((s) => s.eventTitle)).toEqual(["Feier", "Brunch"]);
    const [feier, brunch] = summary;
    expect(feier.persons).toEqual({ adults: 2, children: 1, total: 3 });
    expect(feier.byDiet.vegetarisch).toEqual({ adults: 1, children: 0, total: 1 });
    expect(feier.byDiet.kinder).toEqual({ adults: 0, children: 1, total: 1 });
    expect(feier.byDiet.standard).toEqual({ adults: 1, children: 0, total: 1 });
    expect(feier.byDiet.vegan.total).toBe(0); // Berta hat abgesagt
    expect(feier.allergies).toEqual([
      { label: "Nüsse", adults: 1, children: 1, total: 2 },
      { label: "Laktose", adults: 1, children: 0, total: 1 },
    ]);
    expect(feier.personsWithAllergies).toEqual({ adults: 1, children: 1, total: 2 });
    expect(brunch.persons).toEqual({ adults: 0, children: 1, total: 1 });

    const csv = cateringAnonymousToCsv(summary);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines[0]).toBe("Programmpunkt;Kategorie;Angabe;Erwachsene;Kinder;Gesamt");
    expect(lines).toContain("Feier;Personen;Zugesagt gesamt;2;1;3");
    expect(lines).toContain("Feier;Allergie;Nüsse;1;1;2");
    expect(lines).toContain("Brunch;Essen;Kindermenü;0;1;1");
    for (const name of ["Anna", "Kai", "Otto", "Familie", "Sellerie"]) expect(csv).not.toContain(name);
  });

  it("zerlegt und gruppiert Allergie-Freitext", () => {
    expect(splitAllergies("Nüsse, Laktose und Soja; nüsse.")).toEqual(["Nüsse", "Laktose", "Soja"]);
    expect(splitAllergies("  ")).toEqual([]);
    expect(allergyKey("NÜSSE")).toBe(allergyKey("nuesse"));
  });
});

describe("Backup", () => {
  it("enthält alle Inhaltstabellen, aber keine Sitzungen, Login-Versuche, Hashes oder verschlüsselten Codes", async () => {
    const backup = await buildBackup(db, new Date("2027-01-05T00:00:00Z"));
    expect(Object.keys(backup.tables).sort()).toEqual(
      ["admins", "audit_log", "events", "guests", "household_events", "household_responses", "households", "pages", "photos", "posts", "rsvps", "settings"].sort(),
    );
    expect(backup.tables.households).toHaveLength(4);
    expect(backup.tables.admins[0]).toMatchObject({ name: "Viviane" });
    const json = JSON.stringify(backup);
    for (const secret of ["geheimer-hash", "geheim-enc", "scrypt$", "sitzung-admin-hash", "sitzung-gast-hash", "ip-hash-geheim"]) {
      expect(json, secret).not.toContain(secret);
    }
    expect(backup.tables.admins[0]).not.toHaveProperty("passwordHash");
    expect(backup.tables.households[0]).not.toHaveProperty("codeHash");
    expect(backup.tables.households[0]).not.toHaveProperty("encryptedCode");
    expect(backup.tables.rsvps[0]).not.toHaveProperty("updatedBySession");
    expect(json).toContain("Nüsse, Laktose"); // vollständige Sicherung inkl. Allergien
  });

  it("Auskunft pro Haushalt enthält nur dessen Daten", async () => {
    const data = await buildHouseholdExport(db, id.h.fam);
    expect(data).not.toBeNull();
    expect(data!.household.displayName).toBe("Familie Mit");
    expect(data!.guests.map((g) => g.firstName)).toEqual(["Anna", "Kai"]);
    expect(data!.rsvps).toHaveLength(4);
    expect(data!.invitations.map((i) => i.title)).toEqual(["Feier", "Brunch"]);
    expect(data!.response?.message).toBe("Nachricht von Familie Mit");
    expect(data!.sessions).toEqual([expect.objectContaining({ userAgent: "Testbrowser" })]);
    expect(data!.posts.map((p) => p.slug)).toEqual(["gruss"]);
    expect(data!.photos.map((p) => p.caption)).toEqual(["Familienfoto"]);
    expect(data!.auditLog.map((a) => a.action)).toEqual(["code.regenerate"]);
    const json = JSON.stringify(data);
    for (const other of ["Otto", "Berta", "Sven", "geheimer-hash", "geheim-enc", "sitzung-gast-hash", "photos/aaaaaaaa"]) {
      expect(json, other).not.toContain(other);
    }
    expect(await buildHouseholdExport(db, 999_999)).toBeNull();
  });
});

describe("Export-Verzeichnis", () => {
  it("kennt genau die vier Exporte und baut Dateinamen mit Datum", () => {
    expect(isExportKind("gaesteliste.csv")).toBe(true);
    expect(isExportKind("../etc/passwd")).toBe(false);
    expect(isExportKind("haushalt")).toBe(false);
    expect(exportFilename("catering-anonym.csv", new Date("2027-09-18T12:00:00Z"))).toBe("catering-anonym-2027-09-18.csv");
    expect(exportFilename("backup.json", new Date("2027-09-18T23:30:00Z"))).toBe("backup-2027-09-19.json");
  });

  it("alle Exporte lassen sich erzeugen", async () => {
    for (const def of Object.values(EXPORTS)) {
      const body = await def.build(db, new Date());
      expect(body.length).toBeGreaterThan(10);
    }
  });
});

describe("Dashboard-Abfragen", () => {
  it("Rücklauf zählt vollständige, teilweise und fehlende Antworten", async () => {
    const p = await getResponseProgress(db);
    expect(p.invited).toBe(4);
    // Familie: Kai/Anna alles beantwortet; Ohne: Otto; Absager: Berta → komplett. Still: offen.
    expect(p).toMatchObject({ complete: 3, partial: 0, none: 1 });
    expect(p.ratio).toBeCloseTo(0.75);
    expect(p.open.map((h) => [h.displayName, h.householdId])).toEqual([["Noch Still", id.h.still]]);
  });

  it("letzte Änderungen: neueste zuerst, mit lesbaren Namen", async () => {
    const entries = await getRecentAuditEntries(db, 10);
    expect(entries.map((e) => [e.actionLabel, e.actorLabel])).toEqual([
      ["unbekannt.aktion", "Gelöschter Admin"],
      ["Code neu erzeugt", "Viviane"],
      ["Anmeldung in der Verwaltung", "Viviane"],
    ]);
    expect(await getRecentAuditEntries(db, 1)).toHaveLength(1);
  });

  it("Login-Bremse: Zustand aus Fehlversuchen der letzten 15 min, Spitze der letzten 24 h", async () => {
    const now = new Date("2027-03-01T12:00:00.000Z");
    const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
    const rows = (n: number, minutesAgo: number) =>
      Array.from({ length: n }, () => ({ ipHash: "x", scope: "guest" as const, success: false, createdAt: at(minutesAgo) }));
    await db.insert(loginAttempts).values(rows(200, 300)); // vor 5 h: Sperre war aktiv
    expect(await getLoginBrakeStatus(db, "guest", now)).toMatchObject({
      recentFailures: 0,
      state: "normal",
      blockedInLast24h: true,
      peakLast24h: 200,
    });
    await db.insert(loginAttempts).values(rows(120, 5));
    expect((await getLoginBrakeStatus(db, "guest", now)).state).toBe("gebremst");
    await db.insert(loginAttempts).values(rows(80, 1));
    expect(await getLoginBrakeStatus(db, "guest", now)).toMatchObject({ recentFailures: 200, state: "gesperrt" });
    // Admin-Versuche sind getrennt
    expect((await getLoginBrakeStatus(db, "admin", now)).recentFailures).toBe(0);
  });

  it("gleitendes Fenster", () => {
    expect(maxInSlidingWindow([], 10)).toBe(0);
    expect(maxInSlidingWindow([0, 1, 2, 10, 11, 30], 10)).toBe(3);
    expect(maxInSlidingWindow([0, 9, 10], 10)).toBe(2);
  });
});
