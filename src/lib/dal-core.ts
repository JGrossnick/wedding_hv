/**
 * Kern des Data Access Layers: Sitzungen, Rechte, Login-Prüfung, Rate-Limit-Zählung, Audit.
 *
 * Alle Funktionen bekommen die Datenbank als Parameter (testbar gegen eine Temp-DB) und
 * kennen weder Cookies noch Header. Die request-gebundene Hülle (Cookies, Header, Redirects)
 * ist `src/lib/dal.ts` – Seiten, Actions und Route Handler importieren NUR `dal.ts`.
 */
import "server-only";
import { and, count, eq, gte, lt, min, sql } from "drizzle-orm";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "@/db/schema";
import { admins, auditLog, households, loginAttempts, sessions } from "@/db/schema";
import { hashGuestCode, normalizeGuestCode } from "@/lib/auth/codes";
import {
  hashPassword,
  passwordNeedsRehash,
  verifyPassword,
  verifyPasswordAgainstDummy,
} from "@/lib/auth/password";
import {
  RATE_LIMIT_WINDOW_SECONDS,
  decideRateLimit,
  rateLimitMessage,
  type LoginKind,
  type RateLimitInput,
} from "@/lib/auth/rate-limit";
import {
  computeSessionRenewal,
  generateSessionToken,
  hashSessionToken,
  isSessionExpired,
  isWellFormedSessionToken,
  newSessionExpiry,
  type SessionRole,
} from "@/lib/auth/tokens";

export type Db = LibSQLDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

// ---------------------------------------------------------------------------
// Viewer (schmale DTOs – nie DB-Zeilen nach außen geben)
// ---------------------------------------------------------------------------
export type GuestViewer = {
  kind: "guest";
  /** = sessions.id (SHA-256 des Tokens), nie das Token selbst. */
  sessionId: string;
  householdId: number;
  householdName: string;
  canPost: boolean;
  canUpload: boolean;
};
export type AdminViewer = {
  kind: "admin";
  sessionId: string;
  adminId: number;
  displayName: string;
};
export type Viewer = GuestViewer | AdminViewer;

export type Permission = "post" | "upload";

/** Sitzung inkl. Zeitpunkten (nur intern für die Verlängerung). */
export type SessionRecord = { viewer: Viewer; role: SessionRole; createdAt: Date; expiresAt: Date };

/** Admins dürfen alles; Gäste nur mit dem jeweiligen Haushalts-Recht (frisch aus der DB). */
export function hasPermission(viewer: Viewer, permission: Permission): boolean {
  if (viewer.kind === "admin") return true;
  return permission === "post" ? viewer.canPost : viewer.canUpload;
}

// ---------------------------------------------------------------------------
// Sitzungen
// ---------------------------------------------------------------------------
/** Sucht die Sitzung zum Cookie-Token. Ungültig/abgelaufen/gesperrt → null. Schreibt nichts. */
export async function lookupSession(
  db: DbOrTx,
  token: string | undefined | null,
  now: Date = new Date(),
): Promise<SessionRecord | null> {
  if (!isWellFormedSessionToken(token)) return null;
  const id = hashSessionToken(token);
  const row = await db
    .select({
      id: sessions.id,
      subjectKind: sessions.subjectKind,
      createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt,
      householdId: households.id,
      householdName: households.displayName,
      canPost: households.canPost,
      canUpload: households.canUpload,
      adminId: admins.id,
      adminName: admins.name,
      adminDisabled: admins.disabled,
    })
    .from(sessions)
    .leftJoin(households, eq(sessions.householdId, households.id))
    .leftJoin(admins, eq(sessions.adminId, admins.id))
    .where(eq(sessions.id, id))
    .get();
  if (!row) return null;

  const role: SessionRole = row.subjectKind === "admin" ? "admin" : "guest";
  const createdAt = new Date(row.createdAt);
  const expiresAt = new Date(row.expiresAt);
  if (Number.isNaN(createdAt.getTime()) || Number.isNaN(expiresAt.getTime())) return null;
  if (isSessionExpired({ role, createdAt, expiresAt }, now)) return null;

  if (role === "guest") {
    if (row.householdId === null || row.householdName === null) return null;
    return {
      role,
      createdAt,
      expiresAt,
      viewer: {
        kind: "guest",
        sessionId: row.id,
        householdId: row.householdId,
        householdName: row.householdName,
        canPost: Boolean(row.canPost),
        canUpload: Boolean(row.canUpload),
      },
    };
  }
  if (row.adminId === null || row.adminName === null || row.adminDisabled) return null;
  return {
    role,
    createdAt,
    expiresAt,
    viewer: { kind: "admin", sessionId: row.id, adminId: row.adminId, displayName: row.adminName },
  };
}

export type SessionSubject = { kind: "guest"; householdId: number } | { kind: "admin"; adminId: number };

/** Legt eine neue Sitzung an und liefert das Token (nur fürs Cookie!) und die Ablaufzeit. */
export async function createSession(
  db: DbOrTx,
  subject: SessionSubject,
  options: { userAgent?: string | null; now?: Date } = {},
): Promise<{ token: string; sessionId: string; expiresAt: Date; role: SessionRole }> {
  const now = options.now ?? new Date();
  const role: SessionRole = subject.kind === "admin" ? "admin" : "guest";
  const token = generateSessionToken();
  const sessionId = hashSessionToken(token);
  const expiresAt = newSessionExpiry(role, now);
  await db.insert(sessions).values({
    id: sessionId,
    subjectKind: subject.kind === "admin" ? "admin" : "household",
    householdId: subject.kind === "guest" ? subject.householdId : null,
    adminId: subject.kind === "admin" ? subject.adminId : null,
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    userAgent: options.userAgent ? options.userAgent.slice(0, 200) : null,
  });
  return { token, sessionId, expiresAt, role };
}

/** Löscht die Sitzung zu einem Cookie-Token (Logout, Session-Fixation-Schutz). */
export async function deleteSessionByToken(db: DbOrTx, token: string | undefined | null): Promise<void> {
  if (!isWellFormedSessionToken(token)) return;
  await db.delete(sessions).where(eq(sessions.id, hashSessionToken(token)));
}

/** Abgelaufene Sitzungen entfernen (beim Login aufgerufen, nie beim Rendern). */
export async function purgeExpiredSessions(db: DbOrTx, now: Date = new Date()): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, now.toISOString()));
}

/**
 * Gleitende Verlängerung (SECURITY.md §5). Liefert die neue Ablaufzeit, wenn verlängert wurde,
 * sonst null. Das Cookie setzt der Aufrufer (nur in Server Actions/Route Handlern).
 */
export async function renewSession(db: DbOrTx, record: SessionRecord, now: Date = new Date()): Promise<Date | null> {
  const next = computeSessionRenewal(record, now);
  if (!next) return null;
  await db
    .update(sessions)
    .set({ expiresAt: next.toISOString(), lastSeenAt: now.toISOString() })
    .where(eq(sessions.id, record.viewer.sessionId));
  return next;
}

// ---------------------------------------------------------------------------
// Rate-Limit-Zählung (Entscheidung: src/lib/auth/rate-limit.ts)
// ---------------------------------------------------------------------------
const windowStart = (now: Date) => new Date(now.getTime() - RATE_LIMIT_WINDOW_SECONDS * 1000).toISOString();
const ageSeconds = (iso: string | null, now: Date) =>
  iso === null ? undefined : Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);

/** Zählt Fehlversuche im 15-min-Fenster pro IP-Hash und global (je Login-Art). */
export async function countLoginFailures(
  db: DbOrTx,
  kind: LoginKind,
  ipHash: string,
  now: Date = new Date(),
): Promise<RateLimitInput> {
  const since = windowStart(now);
  const base = and(eq(loginAttempts.scope, kind), eq(loginAttempts.success, false), gte(loginAttempts.createdAt, since));
  const [global] = await db
    .select({ n: count(), oldest: min(loginAttempts.createdAt) })
    .from(loginAttempts)
    .where(base);
  const [ip] = await db
    .select({ n: count(), oldest: min(loginAttempts.createdAt) })
    .from(loginAttempts)
    .where(and(base, eq(loginAttempts.ipHash, ipHash)));
  return {
    kind,
    ipFailures: ip?.n ?? 0,
    globalFailures: global?.n ?? 0,
    oldestIpFailureAgeSeconds: ageSeconds(ip?.oldest ?? null, now),
    oldestGlobalFailureAgeSeconds: ageSeconds(global?.oldest ?? null, now),
  };
}

export async function recordLoginFailure(db: DbOrTx, kind: LoginKind, ipHash: string, now: Date = new Date()) {
  await db.insert(loginAttempts).values({ scope: kind, ipHash, success: false, createdAt: now.toISOString() });
}

/** Einträge älter als 24 h löschen (Datensparsamkeit, SECURITY.md §4.1). */
export async function purgeLoginAttempts(db: DbOrTx, now: Date = new Date()) {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, cutoff));
}

export type RateLimitGate = { allowed: true; delayMs: number } | { allowed: false; message: string };

/** Zählen + entscheiden. Gesperrte Versuche werden NICHT gespeichert (Sperre läuft von selbst aus). */
export async function checkLoginRateLimit(
  db: DbOrTx,
  kind: LoginKind,
  ipHash: string,
  now: Date = new Date(),
): Promise<RateLimitGate> {
  await purgeLoginAttempts(db, now);
  const decision = decideRateLimit(await countLoginFailures(db, kind, ipHash, now));
  if (!decision.allowed) {
    console.warn("login_rate_limited", { kind, reason: decision.reason });
    return { allowed: false, message: rateLimitMessage(decision, kind) };
  }
  return decision;
}

// ---------------------------------------------------------------------------
// Login-Prüfungen
// ---------------------------------------------------------------------------
export const GUEST_LOGIN_ERROR = "Dieser Code passt leider nicht. Bitte prüfe ihn auf deiner Einladungskarte.";
export const ADMIN_LOGIN_ERROR = "Name oder Passwort stimmt nicht.";

type LoginDeps = { now?: Date; sleep?: (ms: number) => Promise<void> };
const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type LoginResult<T> = { ok: true; subject: T } | { ok: false; message: string; rateLimited: boolean };

/** Gast-Login (SECURITY.md §4.1, Schritte 2–6). Legt KEINE Sitzung an. */
export async function attemptGuestLogin(
  db: Db,
  input: { code: string; ipHash: string },
  deps: LoginDeps = {},
): Promise<LoginResult<{ kind: "guest"; householdId: number }>> {
  const now = deps.now ?? new Date();
  const gate = await checkLoginRateLimit(db, "guest", input.ipHash, now);
  if (!gate.allowed) return { ok: false, message: gate.message, rateLimited: true };
  if (gate.delayMs > 0) await (deps.sleep ?? defaultSleep)(gate.delayMs);

  const canonical = normalizeGuestCode(input.code);
  const household = canonical
    ? await db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.codeHash, hashGuestCode(canonical)))
        .get()
    : undefined;
  if (!household) {
    await recordLoginFailure(db, "guest", input.ipHash, now);
    console.warn("login_failed", { kind: "guest" });
    return { ok: false, message: GUEST_LOGIN_ERROR, rateLimited: false };
  }
  return { ok: true, subject: { kind: "guest", householdId: household.id } };
}

/** Admin-Login mit Name + Passwort (SECURITY.md §4.3). Name case-insensitiv. */
export async function attemptAdminLogin(
  db: Db,
  input: { name: string; password: string; ipHash: string },
  deps: LoginDeps = {},
): Promise<LoginResult<{ kind: "admin"; adminId: number }>> {
  const now = deps.now ?? new Date();
  const gate = await checkLoginRateLimit(db, "admin", input.ipHash, now);
  if (!gate.allowed) return { ok: false, message: gate.message, rateLimited: true };
  if (gate.delayMs > 0) await (deps.sleep ?? defaultSleep)(gate.delayMs);

  const admin = await db
    .select({ id: admins.id, passwordHash: admins.passwordHash, disabled: admins.disabled })
    .from(admins)
    .where(sql`lower(${admins.name}) = lower(${input.name.trim()})`)
    .get();
  const valid =
    admin && !admin.disabled
      ? await verifyPassword(input.password, admin.passwordHash)
      : await verifyPasswordAgainstDummy(input.password);
  if (!admin || !valid) {
    await recordLoginFailure(db, "admin", input.ipHash, now);
    console.warn("login_failed", { kind: "admin" });
    return { ok: false, message: ADMIN_LOGIN_ERROR, rateLimited: false };
  }
  const update: Partial<typeof admins.$inferInsert> = { lastLoginAt: now.toISOString() };
  if (passwordNeedsRehash(admin.passwordHash)) update.passwordHash = await hashPassword(input.password);
  await db.update(admins).set(update).where(eq(admins.id, admin.id));
  await writeAudit(db, `admin:${admin.id}`, "admin.login", "admin", admin.id);
  return { ok: true, subject: { kind: "admin", adminId: admin.id } };
}

/** Gibt es schon einen Admin? (Erst-Einrichtung nur ohne.) */
export async function adminExists(db: DbOrTx): Promise<boolean> {
  const row = await db.select({ id: admins.id }).from(admins).limit(1).get();
  return Boolean(row);
}

/**
 * Legt den ERSTEN Admin an – atomar: `INSERT … WHERE NOT EXISTS (SELECT 1 FROM admins)`.
 * Zwei parallele Anfragen können so nicht zwei „erste“ Admins anlegen. Liefert die ID oder null.
 */
export async function createFirstAdmin(db: DbOrTx, name: string, passwordHash: string): Promise<number | null> {
  const result = await db.run(sql`
    insert into ${admins} (name, password_hash)
    select ${name}, ${passwordHash}
    where not exists (select 1 from ${admins})`);
  if (result.rowsAffected !== 1 || result.lastInsertRowid === undefined) return null;
  const id = Number(result.lastInsertRowid);
  await writeAudit(db, `admin:${id}`, "admin.setup", "admin", id);
  return id;
}

// ---------------------------------------------------------------------------
// Audit-Log (nur IDs/Ereignisse – nie Codes, Passwörter, Namen, Allergien)
// ---------------------------------------------------------------------------
export function actorOf(viewer: Viewer | null): string {
  if (!viewer) return "system";
  return viewer.kind === "admin" ? `admin:${viewer.adminId}` : `household:${viewer.householdId}`;
}

export async function writeAudit(
  db: DbOrTx,
  actor: string,
  action: string,
  entity?: string,
  entityId?: string | number,
  details?: Record<string, unknown>,
): Promise<void> {
  await db.insert(auditLog).values({
    actor,
    action,
    entity: entity ?? null,
    entityId: entityId === undefined ? null : String(entityId),
    details: details ?? null,
  });
}
