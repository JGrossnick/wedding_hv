/**
 * DAL gegen eine Temp-DB: Sitzungen, Rechte, Rate-Limit-Zählung, Login-Prüfungen, Erst-Einrichtung.
 * Teil 2 prüft die request-gebundene Hülle (`dal.ts`) mit gemockten Cookies.
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { admins, auditLog, households, loginAttempts, sessions } from "@/db/schema";
import { hashGuestCode } from "@/lib/auth/codes";
import { hashPassword } from "@/lib/auth/password";
import { RATE_LIMITS } from "@/lib/auth/rate-limit";
import {
  GUEST_LOGIN_ERROR,
  adminExists,
  attemptAdminLogin,
  attemptGuestLogin,
  countLoginFailures,
  createFirstAdmin,
  createSession,
  deleteSessionByToken,
  hasPermission,
  lookupSession,
  recordLoginFailure,
  renewSession,
  type Db,
  type Viewer,
} from "@/lib/dal-core";
import { createTestDb } from "./helpers/test-db";

// Testwerte aus .env.example (keine echten Secrets).
const PEPPER = "dev-only-code-pepper-change-me-000000000000";
const SECRET = "dev-only-session-secret-change-me-0000000000";

const holder = vi.hoisted(() => ({ db: null as unknown, cookie: undefined as string | undefined }));
vi.mock("@/db/client", () => ({
  get db() {
    return holder.db;
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "hv_session" && holder.cookie ? { name, value: holder.cookie } : undefined),
    set: vi.fn(),
    delete: vi.fn(),
  }),
  headers: async () => new Headers({ "x-real-ip": "203.0.113.9", "user-agent": "vitest" }),
}));

let db: Db;
let cleanup: () => void;
let hGuest: number, hPoster: number;
const CODE = "SONNE-12345";
const noSleep = async () => {};

beforeAll(async () => {
  vi.stubEnv("CODE_PEPPER", PEPPER);
  vi.stubEnv("SESSION_SECRET", SECRET);
  const t = await createTestDb();
  db = t.db as unknown as Db;
  holder.db = db;
  cleanup = t.cleanup;
});
afterAll(() => {
  cleanup();
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  await db.delete(sessions);
  await db.delete(loginAttempts);
  await db.delete(households);
  await db.delete(admins);
  holder.cookie = undefined;
  [{ id: hGuest }, { id: hPoster }] = await db
    .insert(households)
    .values([
      { displayName: "Gast", codeHash: hashGuestCode(CODE) },
      { displayName: "Poster", codeHash: hashGuestCode("BLUME-54321"), canPost: true },
    ])
    .returning({ id: households.id });
});

describe("Sitzungen", () => {
  it("anlegen, finden, löschen – DB speichert nur den Hash", async () => {
    const s = await createSession(db, { kind: "guest", householdId: hGuest });
    const [row] = await db.select().from(sessions);
    expect(row.id).not.toBe(s.token);
    expect(row.id).toMatch(/^[0-9a-f]{64}$/);
    const found = await lookupSession(db, s.token);
    expect(found?.viewer).toMatchObject({ kind: "guest", householdId: hGuest, householdName: "Gast", canPost: false });
    await deleteSessionByToken(db, s.token);
    expect(await lookupSession(db, s.token)).toBeNull();
  });

  it("ungültige/gefälschte Tokens → null", async () => {
    expect(await lookupSession(db, undefined)).toBeNull();
    expect(await lookupSession(db, "kaputt")).toBeNull();
    expect(await lookupSession(db, "A".repeat(43))).toBeNull(); // wohlgeformt, aber unbekannt
  });

  it("abgelaufene Sitzungen gelten nicht", async () => {
    const created = new Date("2026-01-01T00:00:00.000Z");
    const s = await createSession(db, { kind: "admin", adminId: (await addAdmin("Viviane")).id }, { now: created });
    expect(await lookupSession(db, s.token, new Date("2026-01-10T00:00:00.000Z"))).not.toBeNull();
    expect(await lookupSession(db, s.token, new Date("2026-01-16T00:00:00.000Z"))).toBeNull();
  });

  it("gesperrte Admins verlieren ihre Sitzung sofort", async () => {
    const admin = await addAdmin("Hannes");
    const s = await createSession(db, { kind: "admin", adminId: admin.id });
    expect((await lookupSession(db, s.token))?.viewer.kind).toBe("admin");
    await db.update(admins).set({ disabled: true }).where(eq(admins.id, admin.id));
    expect(await lookupSession(db, s.token)).toBeNull();
  });

  it("Haushalt gelöscht bzw. Code neu erzeugt (Sitzungen gelöscht) → Cookie sofort ungültig", async () => {
    const s = await createSession(db, { kind: "guest", householdId: hGuest });
    await db.delete(sessions).where(eq(sessions.householdId, hGuest));
    expect(await lookupSession(db, s.token)).toBeNull();
  });

  it("gleitende Verlängerung nur unter der Restlaufzeit-Schwelle", async () => {
    const created = new Date("2026-01-01T00:00:00.000Z");
    const s = await createSession(db, { kind: "guest", householdId: hGuest }, { now: created });
    const soon = new Date("2026-01-02T00:00:00.000Z");
    expect(await renewSession(db, (await lookupSession(db, s.token, soon))!, soon)).toBeNull();
    const later = new Date("2026-05-01T00:00:00.000Z"); // < 90 Tage Rest
    const renewed = await renewSession(db, (await lookupSession(db, s.token, later))!, later);
    expect(renewed?.getTime()).toBeGreaterThan(new Date("2026-06-30T00:00:00.000Z").getTime());
  });
});

describe("Rechte (Logik-Regel 5, Grundlage)", () => {
  const guest = (canPost: boolean, canUpload: boolean): Viewer => ({
    kind: "guest",
    sessionId: "x",
    householdId: 1,
    householdName: "H",
    canPost,
    canUpload,
  });
  it("Admins dürfen alles", () => {
    const admin: Viewer = { kind: "admin", sessionId: "x", adminId: 1, displayName: "A" };
    expect(hasPermission(admin, "post")).toBe(true);
    expect(hasPermission(admin, "upload")).toBe(true);
  });
  it("Gäste nur mit Haushalts-Recht", () => {
    expect(hasPermission(guest(false, false), "post")).toBe(false);
    expect(hasPermission(guest(true, false), "post")).toBe(true);
    expect(hasPermission(guest(true, false), "upload")).toBe(false);
    expect(hasPermission(guest(false, true), "upload")).toBe(true);
  });
  it("Rechte werden bei jedem Lookup frisch aus der DB gelesen", async () => {
    const s = await createSession(db, { kind: "guest", householdId: hPoster });
    expect((await lookupSession(db, s.token))?.viewer).toMatchObject({ canPost: true });
    await db.update(households).set({ canPost: false }).where(eq(households.id, hPoster));
    expect((await lookupSession(db, s.token))?.viewer).toMatchObject({ canPost: false });
  });
});

describe("Rate-Limit-Zählung", () => {
  const NOW = new Date("2026-12-14T12:00:00.000Z");
  const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

  it("zählt nur Fehlversuche im 15-min-Fenster, pro IP und global, je Login-Art", async () => {
    await recordLoginFailure(db, "guest", "ip1", minutesAgo(1));
    await recordLoginFailure(db, "guest", "ip1", minutesAgo(10));
    await recordLoginFailure(db, "guest", "ip1", minutesAgo(20)); // außerhalb
    await recordLoginFailure(db, "guest", "ip2", minutesAgo(2));
    await recordLoginFailure(db, "admin", "ip1", minutesAgo(2)); // andere Art
    await db.insert(loginAttempts).values({ scope: "guest", ipHash: "ip1", success: true, createdAt: NOW.toISOString() });
    const c = await countLoginFailures(db, "guest", "ip1", NOW);
    expect(c).toMatchObject({ ipFailures: 2, globalFailures: 3 });
    expect(c.oldestIpFailureAgeSeconds).toBe(600);
  });

  it("11. Fehlversuch derselben IP wird gesperrt; gesperrte Versuche werden nicht gezählt", async () => {
    for (let i = 0; i < RATE_LIMITS.guest.perIp; i++) {
      const r = await attemptGuestLogin(db, { code: "FALSCH-00000", ipHash: "ipX" }, { now: NOW, sleep: noSleep });
      expect(r).toMatchObject({ ok: false, rateLimited: false, message: GUEST_LOGIN_ERROR });
    }
    const blocked = await attemptGuestLogin(db, { code: CODE, ipHash: "ipX" }, { now: NOW, sleep: noSleep });
    expect(blocked).toMatchObject({ ok: false, rateLimited: true });
    expect((await countLoginFailures(db, "guest", "ipX", NOW)).ipFailures).toBe(RATE_LIMITS.guest.perIp);
    // Andere IP ist nicht betroffen
    expect((await attemptGuestLogin(db, { code: CODE, ipHash: "ipY" }, { now: NOW, sleep: noSleep })).ok).toBe(true);
    // Nach 15 Minuten wieder frei
    const later = new Date(NOW.getTime() + 15 * 60_000 + 1000);
    expect((await attemptGuestLogin(db, { code: CODE, ipHash: "ipX" }, { now: later, sleep: noSleep })).ok).toBe(true);
  });

  it("Erfolg setzt den Zähler nicht zurück", async () => {
    await attemptGuestLogin(db, { code: "FALSCH-00000", ipHash: "ipZ" }, { now: NOW, sleep: noSleep });
    expect((await attemptGuestLogin(db, { code: CODE, ipHash: "ipZ" }, { now: NOW, sleep: noSleep })).ok).toBe(true);
    expect((await countLoginFailures(db, "guest", "ipZ", NOW)).ipFailures).toBe(1);
  });

  it("globale Bremse: Verzögerung ab Schwelle, Sperre bei 200", async () => {
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ scope: "guest" as const, ipHash: `bot${i}`, success: false, createdAt: minutesAgo(1).toISOString() }));
    await db.insert(loginAttempts).values(rows(RATE_LIMITS.guest.globalSlowdown));
    const sleep = vi.fn(async () => {});
    expect((await attemptGuestLogin(db, { code: CODE, ipHash: "neu" }, { now: NOW, sleep })).ok).toBe(true);
    expect(sleep).toHaveBeenCalledWith(2000);
    await db.insert(loginAttempts).values(rows(RATE_LIMITS.guest.globalBlock - RATE_LIMITS.guest.globalSlowdown));
    expect(await attemptGuestLogin(db, { code: CODE, ipHash: "neu2" }, { now: NOW, sleep })).toMatchObject({ ok: false, rateLimited: true });
  });

  it("löscht Einträge älter als 24 h beim Login", async () => {
    await recordLoginFailure(db, "guest", "alt", new Date(NOW.getTime() - 25 * 3600_000));
    await attemptGuestLogin(db, { code: CODE, ipHash: "x" }, { now: NOW, sleep: noSleep });
    expect(await db.select().from(loginAttempts).where(eq(loginAttempts.ipHash, "alt"))).toHaveLength(0);
  });
});

describe("Gast-Login", () => {
  it("akzeptiert Code tolerant (klein, ohne Bindestrich)", async () => {
    const r = await attemptGuestLogin(db, { code: " sonne12345 ", ipHash: "a" }, { sleep: noSleep });
    expect(r).toEqual({ ok: true, subject: { kind: "guest", householdId: hGuest } });
  });
  it("gleiche Meldung für Formatfehler und unbekannten Code; Fehlversuch ohne Code gespeichert", async () => {
    const a = await attemptGuestLogin(db, { code: "quatsch", ipHash: "b" }, { sleep: noSleep });
    const b = await attemptGuestLogin(db, { code: "SONNE-99999", ipHash: "b" }, { sleep: noSleep });
    expect(a).toMatchObject({ ok: false, message: GUEST_LOGIN_ERROR });
    expect(b).toMatchObject({ ok: false, message: GUEST_LOGIN_ERROR });
    const rows = await db.select().from(loginAttempts);
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toMatch(/SONNE|quatsch/i);
  });
});

async function addAdmin(name: string, password = "ein langes Test-Passwort") {
  const [row] = await db.insert(admins).values({ name, passwordHash: await hashPassword(password) }).returning();
  return row;
}

describe("Admin-Login & Erst-Einrichtung", () => {
  it("Name case-insensitiv, falsches Passwort und unbekannter Name gleiche Meldung", async () => {
    const admin = await addAdmin("Viviane");
    const ok = await attemptAdminLogin(db, { name: "viviane", password: "ein langes Test-Passwort", ipHash: "i" }, { sleep: noSleep });
    expect(ok).toEqual({ ok: true, subject: { kind: "admin", adminId: admin.id } });
    const wrong = await attemptAdminLogin(db, { name: "Viviane", password: "falsch-falsch-falsch", ipHash: "i" }, { sleep: noSleep });
    const unknown = await attemptAdminLogin(db, { name: "Niemand", password: "falsch-falsch-falsch", ipHash: "i" }, { sleep: noSleep });
    expect(wrong).toMatchObject({ ok: false, message: "Name oder Passwort stimmt nicht." });
    expect(unknown).toMatchObject({ ok: false, message: "Name oder Passwort stimmt nicht." });
    const audit = await db.select().from(auditLog).where(eq(auditLog.action, "admin.login"));
    expect(audit.length).toBeGreaterThan(0);
  }, 20_000);

  it("Admin-Rate-Limit: 5 Fehlversuche pro IP", async () => {
    await addAdmin("Hannes");
    for (let i = 0; i < RATE_LIMITS.admin.perIp; i++) {
      await attemptAdminLogin(db, { name: "Hannes", password: "falsch-falsch-falsch", ipHash: "adm" }, { sleep: noSleep });
    }
    const r = await attemptAdminLogin(db, { name: "Hannes", password: "ein langes Test-Passwort", ipHash: "adm" }, { sleep: noSleep });
    expect(r).toMatchObject({ ok: false, rateLimited: true });
  }, 30_000);

  it("ersten Admin nur einmal anlegen – auch bei parallelen Anfragen", async () => {
    expect(await adminExists(db)).toBe(false);
    const results = await Promise.all([createFirstAdmin(db, "Eins", "$h1"), createFirstAdmin(db, "Zwei", "$h2")]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
    expect(await db.select().from(admins)).toHaveLength(1);
    expect(await createFirstAdmin(db, "Drei", "$h3")).toBeNull();
  });
});

describe("dal.ts (request-gebunden)", () => {
  it("getSession/requireGuest/requireAdmin/requirePermission", async () => {
    const dal = await import("@/lib/dal");
    // ohne Cookie → Redirect auf /login
    await expect(dal.requireViewer()).rejects.toMatchObject({ digest: expect.stringContaining("/login") });

    const guest = await createSession(db, { kind: "guest", householdId: hGuest });
    holder.cookie = guest.token;
    expect(await dal.requireGuest()).toMatchObject({ householdId: hGuest });
    await expect(dal.requireAdmin()).rejects.toMatchObject({ digest: expect.stringContaining("/admin/login") });
    await expect(dal.requirePermission("post")).rejects.toBeInstanceOf(dal.PermissionError);

    const admin = await addAdmin("Trauzeugin");
    holder.cookie = (await createSession(db, { kind: "admin", adminId: admin.id })).token;
    await expect(dal.requireGuest()).rejects.toMatchObject({ digest: expect.stringContaining("/admin") });
    expect(await dal.requirePermission("upload")).toMatchObject({ kind: "admin" });
  });

  it("currentIpHash pseudonymisiert die IP", async () => {
    const dal = await import("@/lib/dal");
    const h = await dal.currentIpHash();
    expect(h).toMatch(/^[0-9a-f]{32}$/);
    expect(h).not.toContain("203.0.113.9");
  });
});
