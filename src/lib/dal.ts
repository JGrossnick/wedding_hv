/**
 * Data Access Layer – EINZIGE Stelle für Sitzung und Rechte (docs/SECURITY.md §7).
 *
 * - Seiten/Server Components: `requireViewer()` / `requireGuest()` / `requireAdmin()` IMMER
 *   zuerst, erst danach Daten laden. Aufrufe liegen hinter `<Suspense>` (Cache Components).
 * - Server Actions: dieselben `require…()` als erste Zeile + `renewCurrentSession()`.
 * - Route Handler: `getSession()` → null ⇒ 401 (kein Redirect).
 *
 * Schreibende Sitzungsfunktionen (Login/Logout/Verlängerung) setzen Cookies und dürfen nur
 * in Server Actions bzw. Route Handlern laufen, nie beim Rendern.
 * Der DB-gebundene Kern liegt in `dal-core.ts` (testbar ohne Request).
 */
import "server-only";
import { cookies, headers } from "next/headers";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db/client";
import { clientIpFromHeaders } from "@/lib/auth/client-ip";
import { hashIp, sessionCookieName, sessionCookieOptions } from "@/lib/auth/tokens";
import {
  actorOf,
  createSession,
  deleteSessionByToken,
  hasPermission,
  lookupSession,
  purgeExpiredSessions,
  renewSession,
  writeAudit,
  type AdminViewer,
  type GuestViewer,
  type Permission,
  type SessionSubject,
  type Viewer,
} from "./dal-core";

export type { AdminViewer, GuestViewer, Permission, Viewer } from "./dal-core";
export { hasPermission } from "./dal-core";

async function readSessionToken(): Promise<string | undefined> {
  const token = (await cookies()).get(sessionCookieName())?.value;
  // Partial Prefetching kann cookies() schon beim Runtime-Prerender auflösen;
  // die folgende Sitzungsprüfung (Zeitvergleich, DB) gehört aber immer in den Request.
  await io();
  return token;
}

/** Sitzung inkl. Zeiten – pro Render-Durchlauf nur eine DB-Abfrage (React `cache`). */
const currentSessionRecord = cache(async () => lookupSession(db, await readSessionToken()));

/** Aktueller Viewer oder null. Liest Cookies → nur hinter `<Suspense>` verwenden. */
export const getSession = cache(async (): Promise<Viewer | null> => (await currentSessionRecord())?.viewer ?? null);

/** Gast oder Admin – sonst Umleitung auf /login. */
export async function requireViewer(): Promise<Viewer> {
  const viewer = await getSession();
  if (!viewer) redirect("/login");
  return viewer;
}

/** Nur Gäste (Haushalt). Admins → /admin, ohne Sitzung → /login. */
export async function requireGuest(): Promise<GuestViewer> {
  const viewer = await requireViewer();
  if (viewer.kind !== "guest") redirect("/admin");
  return viewer;
}

/** Nur Admins – sonst /admin/login. */
export async function requireAdmin(): Promise<AdminViewer> {
  const viewer = await getSession();
  if (!viewer || viewer.kind !== "admin") redirect("/admin/login");
  return viewer;
}

export class PermissionError extends Error {
  constructor(public readonly permission: Permission) {
    super("permission_denied");
    this.name = "PermissionError";
  }
}

/**
 * Recht „Blog schreiben“ bzw. „Fotos hochladen“. Admin immer; Gast nach Haushalts-Flag.
 * Ohne Sitzung → /login; ohne Recht → `PermissionError` (Action fängt und meldet freundlich).
 */
export async function requirePermission(permission: Permission): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!hasPermission(viewer, permission)) throw new PermissionError(permission);
  return viewer;
}

// ---------------------------------------------------------------------------
// Schreibende Sitzungsfunktionen – NUR in Server Actions / Route Handlern
// ---------------------------------------------------------------------------
async function setSessionCookie(token: string, role: "guest" | "admin", expiresAt: Date) {
  (await cookies()).set(sessionCookieName(), token, sessionCookieOptions(role, expiresAt));
}

/**
 * Startet eine neue Sitzung (nach erfolgreichem Login). Löscht vorher eine evtl. vorhandene
 * Sitzung aus dem Cookie (Session-Fixation, SECURITY.md §5) und räumt Abgelaufenes auf.
 */
export async function startSession(subject: SessionSubject): Promise<void> {
  const previous = await readSessionToken();
  await deleteSessionByToken(db, previous);
  await purgeExpiredSessions(db);
  const userAgent = (await headers()).get("user-agent");
  const { token, expiresAt, role } = await createSession(db, subject, {
    userAgent,
  });
  await setSessionCookie(token, role, expiresAt);
}

/** Logout: DB-Eintrag löschen und Cookie entfernen. Liefert die Art der beendeten Sitzung. */
export async function endSession(): Promise<Viewer["kind"] | null> {
  const token = await readSessionToken();
  const record = await lookupSession(db, token);
  await deleteSessionByToken(db, token);
  (await cookies()).delete(sessionCookieName());
  return record?.viewer.kind ?? null;
}

/** Gleitende Verlängerung (SECURITY.md §5) – in Actions nach dem `require…()` aufrufen. */
export async function renewCurrentSession(): Promise<void> {
  const record = await lookupSession(db, await readSessionToken());
  if (!record) return;
  const next = await renewSession(db, record);
  const token = await readSessionToken();
  if (next && token) await setSessionCookie(token, record.role, next);
}

/** Pseudonymisierte Client-IP (HMAC) für das Rate-Limit. Die Klartext-IP verlässt die Funktion nie. */
export async function currentIpHash(): Promise<string> {
  return hashIp(clientIpFromHeaders(await headers()));
}

/** Audit-Eintrag für eine Admin-/Sicherheitsaktion (nur IDs, keine Inhalte). */
export async function audit(viewer: Viewer | null, action: string, entity?: string, entityId?: string | number) {
  await writeAudit(db, actorOf(viewer), action, entity, entityId);
}
