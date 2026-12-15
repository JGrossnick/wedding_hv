/** Admin-Konten: letzter Admin, Selbst-Deaktivierung, Passwortwechsel. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admins, loginAttempts, sessions } from "@/db/schema";
import { changeOwnPassword, createAdmin, listAdmins, setAdminDisabled } from "@/lib/admin/admins";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { RATE_LIMITS } from "@/lib/auth/rate-limit";
import { createSession, type Db } from "@/lib/dal-core";
import { createTestDb } from "./helpers/test-db";

let db: Db;
let cleanup: () => void;

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());

describe("Admins verwalten", () => {
  it("letzter aktiver Admin ist nicht deaktivierbar, sich selbst auch nicht", async () => {
    const a = await createAdmin(db, "Viviane", "hash-a");
    const b = await createAdmin(db, "Hannes", "hash-b");
    expect(await createAdmin(db, "viviane", "x")).toEqual({ ok: false, reason: "taken" });
    if (!a.ok || !b.ok) throw new Error("setup");

    expect(await setAdminDisabled(db, a.id, a.id, true)).toEqual({ ok: false, reason: "self" });

    await createSession(db, { kind: "admin", adminId: b.id });
    expect(await setAdminDisabled(db, a.id, b.id, true)).toEqual({ ok: true });
    expect(await db.select().from(sessions).where(eq(sessions.adminId, b.id))).toHaveLength(0);

    // b ist deaktiviert → a ist der letzte aktive; b (als Akteur, z. B. alte Anfrage) darf a nicht deaktivieren
    expect(await setAdminDisabled(db, b.id, a.id, true)).toEqual({ ok: false, reason: "last" });
    expect((await listAdmins(db)).find((x) => x.id === a.id)!.disabled).toBe(false);

    expect(await setAdminDisabled(db, a.id, b.id, false)).toEqual({ ok: true });
    expect(await setAdminDisabled(db, a.id, 9999, true)).toEqual({ ok: false, reason: "missing" });
  });

  it("Passwort ändern: altes Passwort nötig, andere Sitzungen werden beendet", async () => {
    const created = await createAdmin(db, "Kim", await hashPassword("altes Passwort 123"));
    if (!created.ok) throw new Error("setup");
    const keep = await createSession(db, { kind: "admin", adminId: created.id });
    await createSession(db, { kind: "admin", adminId: created.id });

    expect(await changeOwnPassword(db, created.id, keep.sessionId, "falsch", "neu", { ipHash: "ip-kim" })).toEqual({ ok: false, reason: "wrong_password" });
    const res = await changeOwnPassword(db, created.id, keep.sessionId, "altes Passwort 123", await hashPassword("neues Passwort 456"), {
      ipHash: "ip-kim",
    });
    expect(res).toEqual({ ok: true });
    const left = await db.select().from(sessions).where(eq(sessions.adminId, created.id));
    expect(left.map((s) => s.id)).toEqual([keep.sessionId]);
    const row = await db.select().from(admins).where(eq(admins.id, created.id)).get();
    expect(await verifyPassword("neues Passwort 456", row!.passwordHash)).toBe(true);
  });

  it("Passwort ändern: Fehlversuche zählen wie Admin-Logins, danach gesperrt (Audit F9)", async () => {
    await db.delete(loginAttempts);
    const created = await createAdmin(db, "Robin", await hashPassword("altes Passwort 123"));
    if (!created.ok) throw new Error("setup");
    const s = await createSession(db, { kind: "admin", adminId: created.id });
    const opts = { ipHash: "ip-robin" };

    for (let i = 0; i < RATE_LIMITS.admin.perIp; i++) {
      expect(await changeOwnPassword(db, created.id, s.sessionId, `falsch ${i}`, "neu", opts)).toEqual({
        ok: false,
        reason: "wrong_password",
      });
    }
    const failures = await db.select().from(loginAttempts).where(eq(loginAttempts.ipHash, "ip-robin"));
    expect(failures).toHaveLength(RATE_LIMITS.admin.perIp);
    expect(failures.every((f) => f.scope === "admin" && !f.success)).toBe(true);

    // Auch mit dem richtigen Passwort gesperrt – das Passwort bleibt unverändert.
    const blocked = await changeOwnPassword(db, created.id, s.sessionId, "altes Passwort 123", "neuer-hash", opts);
    expect(blocked.ok).toBe(false);
    if (blocked.ok) throw new Error("unreachable");
    expect(blocked.reason).toBe("rate_limited");
    expect("message" in blocked && blocked.message).toMatch(/Zu viele Versuche/);
    const row = await db.select().from(admins).where(eq(admins.id, created.id)).get();
    expect(await verifyPassword("altes Passwort 123", row!.passwordHash)).toBe(true);

    // Andere IP ist nicht betroffen.
    expect(
      await changeOwnPassword(db, created.id, s.sessionId, "altes Passwort 123", await hashPassword("neues Passwort 456"), {
        ipHash: "ip-anders",
      }),
    ).toEqual({ ok: true });
  });
});
