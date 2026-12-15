/**
 * Admin-Konten verwalten (nur Admin). Regeln:
 * - Niemand deaktiviert sich selbst; der letzte aktive Admin bleibt immer aktiv.
 * - Deaktivieren beendet alle Sitzungen dieses Admins.
 * - Passwort ändern → alle ANDEREN Sitzungen dieses Admins löschen (SECURITY.md §5).
 * - Passwort ändern prüft das alte Passwort mit demselben Rate-Limit wie der Admin-Login
 *   (Audit F9): falsches altes Passwort = Fehlversuch, nach 5 Fehlversuchen/15 min gesperrt.
 */
import "server-only";
import { and, asc, count, eq, ne, sql } from "drizzle-orm";
import { admins, sessions } from "@/db/schema";
import { verifyPassword } from "@/lib/auth/password";
import { checkLoginRateLimit, recordLoginFailure, writeAudit, type Db, type DbOrTx } from "@/lib/dal-core";

export type AdminListItem = { id: number; name: string; disabled: boolean; lastLoginAt: string | null };

export async function listAdmins(db: DbOrTx): Promise<AdminListItem[]> {
  return db
    .select({ id: admins.id, name: admins.name, disabled: admins.disabled, lastLoginAt: admins.lastLoginAt })
    .from(admins)
    .orderBy(asc(admins.name));
}

export type CreateAdminResult = { ok: true; id: number } | { ok: false; reason: "taken" };

export async function createAdmin(db: DbOrTx, name: string, passwordHash: string): Promise<CreateAdminResult> {
  const taken = await db.select({ id: admins.id }).from(admins).where(sql`lower(${admins.name}) = lower(${name})`).get();
  if (taken) return { ok: false, reason: "taken" };
  const [row] = await db.insert(admins).values({ name, passwordHash }).returning({ id: admins.id });
  return { ok: true, id: row.id };
}

export type DisableResult = { ok: true } | { ok: false; reason: "self" | "last" | "missing" };

/** Admin (de)aktivieren – mit Schutz vor Selbst-Aussperrung. */
export async function setAdminDisabled(db: Db, actorId: number, targetId: number, disabled: boolean): Promise<DisableResult> {
  if (disabled && actorId === targetId) return { ok: false, reason: "self" };
  return db.transaction(async (tx) => {
    const target = await tx.select({ id: admins.id, disabled: admins.disabled }).from(admins).where(eq(admins.id, targetId)).get();
    if (!target) return { ok: false, reason: "missing" } as const;
    if (disabled && !target.disabled) {
      const others = await tx
        .select({ n: count() })
        .from(admins)
        .where(and(eq(admins.disabled, false), ne(admins.id, targetId)))
        .get();
      if ((others?.n ?? 0) === 0) return { ok: false, reason: "last" } as const;
    }
    await tx.update(admins).set({ disabled }).where(eq(admins.id, targetId));
    if (disabled) await tx.delete(sessions).where(eq(sessions.adminId, targetId));
    await writeAudit(tx, `admin:${actorId}`, disabled ? "admin.disable" : "admin.enable", "admin", targetId);
    return { ok: true } as const;
  });
}

export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; reason: "wrong_password" | "missing" }
  | { ok: false; reason: "rate_limited"; message: string };

/**
 * Eigenes Passwort ändern (altes Passwort nötig); andere Sitzungen werden beendet.
 * `ipHash` (pseudonymisierte IP aus der DAL) für das Rate-Limit – wie beim Admin-Login.
 */
export async function changeOwnPassword(
  db: Db,
  adminId: number,
  currentSessionId: string,
  currentPassword: string,
  newPasswordHash: string,
  options: { ipHash: string; now?: Date },
): Promise<ChangePasswordResult> {
  const gate = await checkLoginRateLimit(db, "admin", options.ipHash, options.now);
  if (!gate.allowed) return { ok: false, reason: "rate_limited", message: gate.message };
  const row = await db.select({ hash: admins.passwordHash }).from(admins).where(eq(admins.id, adminId)).get();
  if (!row) return { ok: false, reason: "missing" };
  if (!(await verifyPassword(currentPassword, row.hash))) {
    await recordLoginFailure(db, "admin", options.ipHash, options.now);
    return { ok: false, reason: "wrong_password" };
  }
  await db.transaction(async (tx) => {
    await tx.update(admins).set({ passwordHash: newPasswordHash }).where(eq(admins.id, adminId));
    await tx.delete(sessions).where(and(eq(sessions.adminId, adminId), ne(sessions.id, currentSessionId)));
    await writeAudit(tx, `admin:${adminId}`, "admin.password_change", "admin", adminId);
  });
  return { ok: true };
}
