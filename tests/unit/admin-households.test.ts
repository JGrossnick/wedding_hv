/**
 * Admin: Haushalte, Codes, Einladungen (Temp-DB). Testwerte aus .env.example – keine Secrets.
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { events, guests, householdEvents, households, rsvps, sessions } from "@/db/schema";
import {
  addGuest,
  createHousehold,
  deleteGuest,
  filterHouseholds,
  listCodes,
  listHouseholds,
  loadHouseholdDetail,
  logoutAllGuests,
  regenerateCode,
  responseState,
  revealCode,
  setInvitations,
  updateHousehold,
  type HouseholdInput,
} from "@/lib/admin/households";
import { attemptGuestLogin, createSession, lookupSession, type Db } from "@/lib/dal-core";
import { publicBaseUrl, qrLoginUrl } from "@/lib/admin/public-url";
import { createTestDb } from "./helpers/test-db";

let db: Db;
let cleanup: () => void;
let ev1: number, ev2: number;
const noSleep = async () => {};

const base = (over: Partial<HouseholdInput> = {}): HouseholdInput => ({
  displayName: "Familie Test",
  notes: null,
  canPost: false,
  canUpload: false,
  maxCompanions: 1,
  childrenAllowed: false,
  eventIds: [],
  ...over,
});

beforeAll(async () => {
  vi.stubEnv("CODE_PEPPER", "dev-only-code-pepper-change-me-000000000000");
  vi.stubEnv("SESSION_SECRET", "dev-only-session-secret-change-me-0000000000");
  const t = await createTestDb();
  db = t.db as unknown as Db;
  cleanup = t.cleanup;
  [{ id: ev1 }] = await db.insert(events).values({ title: "Feier", startsAt: "2027-09-18T12:00:00.000Z" }).returning({ id: events.id });
  [{ id: ev2 }] = await db.insert(events).values({ title: "Brunch", startsAt: "2027-09-19T08:00:00.000Z" }).returning({ id: events.id });
});
afterAll(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("Haushalt anlegen", () => {
  it("erzeugt Code (nur Hash + Chiffrat gespeichert) und Einladungen; Login mit dem Code klappt", async () => {
    const { id, code } = await createHousehold(db, base({ eventIds: [ev1, 999_999] }));
    const row = await db.select().from(households).where(eq(households.id, id)).get();
    expect(row!.codeHash).not.toContain(code);
    expect(row!.encryptedCode).not.toContain(code);
    expect(revealCode(row!.encryptedCode, id)).toBe(code);
    // Chiffrat ist an die Haushalts-ID gebunden
    expect(revealCode(row!.encryptedCode, id + 1)).toBeNull();
    const inv = await db.select().from(householdEvents).where(eq(householdEvents.householdId, id));
    expect(inv.map((i) => i.eventId)).toEqual([ev1]); // unbekannte Programmpunkt-ID ignoriert
    const login = await attemptGuestLogin(db, { code: code.toLowerCase(), ipHash: "a".repeat(32) }, { sleep: noSleep });
    expect(login).toMatchObject({ ok: true, subject: { householdId: id } });
    expect((await listCodes(db, [id]))[0].code).toBe(code);
  });
});

describe("Code neu erzeugen", () => {
  it("macht den alten Code ungültig und widerruft alle Sitzungen des Haushalts – andere bleiben", async () => {
    const a = await createHousehold(db, base({ displayName: "A" }));
    const b = await createHousehold(db, base({ displayName: "B" }));
    const sa = await createSession(db, { kind: "guest", householdId: a.id });
    const sb = await createSession(db, { kind: "guest", householdId: b.id });
    expect(await lookupSession(db, sa.token)).not.toBeNull();

    const fresh = await regenerateCode(db, a.id);
    expect(fresh).toMatch(/^[A-Z]+-\d{5}$/);
    expect(fresh).not.toBe(a.code);
    expect(await lookupSession(db, sa.token)).toBeNull();
    expect(await lookupSession(db, sb.token)).not.toBeNull();

    const old = await attemptGuestLogin(db, { code: a.code, ipHash: "b".repeat(32) }, { sleep: noSleep });
    expect(old.ok).toBe(false);
    const neu = await attemptGuestLogin(db, { code: fresh!, ipHash: "b".repeat(32) }, { sleep: noSleep });
    expect(neu.ok).toBe(true);
    expect((await loadHouseholdDetail(db, a.id))!.code).toBe(fresh);
    expect(await regenerateCode(db, 987_654)).toBeNull();
  });

  it("„Alle Gäste abmelden“ löscht nur Gast-Sitzungen", async () => {
    const h = await createHousehold(db, base({ displayName: "C" }));
    await createSession(db, { kind: "guest", householdId: h.id });
    const n = await logoutAllGuests(db);
    expect(n).toBeGreaterThan(0);
    const left = await db.select().from(sessions).where(eq(sessions.subjectKind, "household"));
    expect(left).toHaveLength(0);
  });
});

describe("Einladungen und Versionen", () => {
  it("Einladung entfernen löscht die zugehörigen Zusagen", async () => {
    const h = await createHousehold(db, base({ displayName: "D", eventIds: [ev1, ev2] }));
    const g = await addGuest(db, h.id, { firstName: "Dora", lastName: "", isChild: false, isCompanion: false, diet: "standard" });
    await db.insert(rsvps).values([
      { guestId: g!, eventId: ev1, status: "zugesagt" },
      { guestId: g!, eventId: ev2, status: "abgesagt" },
    ]);
    await setInvitations(db, h.id, [ev1]);
    const left = await db.select().from(rsvps).where(eq(rsvps.guestId, g!));
    expect(left.map((r) => r.eventId)).toEqual([ev1]);
    await setInvitations(db, h.id, []);
    expect(await db.select().from(rsvps).where(eq(rsvps.guestId, g!))).toHaveLength(0);
  });

  it("optimistische Versionsprüfung: veraltete Version → Konflikt, nichts überschrieben", async () => {
    const h = await createHousehold(db, base({ displayName: "E" }));
    const first = await updateHousehold(db, h.id, 1, base({ displayName: "E neu", canUpload: true }));
    expect(first).toEqual({ ok: true, version: 2 });
    const stale = await updateHousehold(db, h.id, 1, base({ displayName: "E alt" }));
    expect(stale).toEqual({ ok: false, reason: "conflict" });
    const row = await db.select().from(households).where(eq(households.id, h.id)).get();
    expect(row).toMatchObject({ displayName: "E neu", canUpload: true, version: 2 });
    expect(await updateHousehold(db, 424_242, 1, base())).toEqual({ ok: false, reason: "missing" });
    // Personenänderung erhöht ebenfalls die Version
    const gid = await addGuest(db, h.id, { firstName: "Eva", lastName: "", isChild: false, isCompanion: false, diet: "vegan" });
    expect((await loadHouseholdDetail(db, h.id))!.version).toBe(3);
    // fremder Haushalt kann die Person nicht löschen
    expect(await deleteGuest(db, h.id + 1000, gid!)).toBe(false);
    expect(await db.select().from(guests).where(eq(guests.id, gid!))).toHaveLength(1);
  });
});

describe("Liste, Suche und Status", () => {
  it("berechnet den Antwortstatus", () => {
    expect(responseState(0, 0)).toBe("nicht nötig");
    expect(responseState(4, 0)).toBe("keine");
    expect(responseState(4, 2)).toBe("teilweise");
    expect(responseState(4, 4)).toBe("vollständig");
  });

  it("filtert nach Name und Status", async () => {
    const h = await createHousehold(db, base({ displayName: "Familie Zander", eventIds: [ev1] }));
    const g = await addGuest(db, h.id, { firstName: "Zoe", lastName: "Zander", isChild: false, isCompanion: false, diet: "standard" });
    await db.insert(rsvps).values({ guestId: g!, eventId: ev1, status: "zugesagt" });
    const all = await listHouseholds(db);
    const z = all.find((x) => x.id === h.id)!;
    expect(z).toMatchObject({ state: "vollständig", accepted: 1, guestNames: ["Zoe Zander"] });
    expect(filterHouseholds(all, "zoe", "alle").map((x) => x.id)).toEqual([h.id]);
    expect(filterHouseholds(all, "", "vollständig").map((x) => x.id)).toContain(h.id);
    expect(filterHouseholds(all, "zander", "keine")).toHaveLength(0);
  });
});

describe("QR-Adresse", () => {
  it("nutzt Einstellung, dann Vercel-Produktionsadresse, dann Header", () => {
    const h = new Headers({ host: "localhost:3100" });
    expect(publicBaseUrl("https://hochzeit.example.org/", h, {})).toBe("https://hochzeit.example.org");
    expect(publicBaseUrl("", h, { VERCEL_PROJECT_PRODUCTION_URL: "wedding.vercel.app" })).toBe("https://wedding.vercel.app");
    expect(publicBaseUrl("", h, {})).toBe("http://localhost:3100");
    expect(publicBaseUrl("", new Headers({ host: "evil.example/<x>" }), {})).toBe("http://localhost:3000");
    expect(qrLoginUrl("https://x.example", "sonne 12345")).toBe("https://x.example/l#SONNE-12345");
  });
});
