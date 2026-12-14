/**
 * Zusätzliche Abfragen für das Admin-Dashboard (`/admin`): Rücklauf, Audit-Log, Login-Bremse.
 *
 * Wie `queries.ts`: reine Funktionen mit `db` als Parameter, keine Rechteprüfung – die Seite
 * ruft vorher `requireAdmin()` auf. Nie in `use cache` (Zusagen/Allergien, SECURITY.md §7).
 */
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { admins, auditLog, householdEvents, households, loginAttempts } from "@/db/schema";
import { RATE_LIMITS, RATE_LIMIT_WINDOW_SECONDS, type LoginKind } from "@/lib/auth/rate-limit";
import { type Database, getHouseholdsWithoutResponse, type HouseholdWithoutResponse } from "./queries";

// ---------------------------------------------------------------------------
// Rücklauf (Haushalte)
// ---------------------------------------------------------------------------
export interface ResponseProgress {
  /** Haushalte mit mindestens einer Einladung. */
  invited: number;
  /** Alles beantwortet. */
  complete: number;
  /** Teilweise beantwortet (einzelne Personen/Programmpunkte offen). */
  partial: number;
  /** Noch gar nichts beantwortet. */
  none: number;
  /** complete / invited (0–1); 0 ohne eingeladene Haushalte. */
  ratio: number;
  /** Liste aller Haushalte mit offenen Antworten (für „noch keine Antwort“). */
  open: HouseholdWithoutResponse[];
}

export async function getResponseProgress(db: Database): Promise<ResponseProgress> {
  const [invitedRows, open] = await Promise.all([
    db.selectDistinct({ householdId: householdEvents.householdId }).from(householdEvents),
    getHouseholdsWithoutResponse(db),
  ]);
  const invited = invitedRows.length;
  const partial = open.filter((h) => h.state === "teilweise").length;
  const none = open.length - partial;
  const complete = Math.max(0, invited - open.length);
  return { invited, complete, partial, none, ratio: invited > 0 ? complete / invited : 0, open };
}

// ---------------------------------------------------------------------------
// Letzte Änderungen (Audit-Log)
// ---------------------------------------------------------------------------
export interface AuditEntryView {
  id: number;
  createdAt: string;
  action: string;
  /** Lesbare Beschreibung der Aktion (Deutsch). */
  actionLabel: string;
  /** Lesbarer Name des Handelnden (Admin-Name, Haushaltsname oder „System“). */
  actorLabel: string;
  entity: string | null;
  entityId: string | null;
}

/** Bekannte Aktionen → deutsche Beschriftung. Unbekannte werden roh angezeigt. */
const ACTION_LABELS: Record<string, string> = {
  "admin.login": "Anmeldung in der Verwaltung",
  "admin.setup": "Erst-Einrichtung",
  "admin.create": "Admin angelegt",
  "admin.update": "Admin geändert",
  "admin.delete": "Admin gelöscht",
  "admin.disable": "Admin deaktiviert",
  "admin.enable": "Admin wieder aktiviert",
  "admin.password_change": "Eigenes Passwort geändert",
  "sessions.logout_all_guests": "Alle Gäste abgemeldet",
  "household.create": "Haushalt angelegt",
  "household.update": "Haushalt geändert",
  "household.delete": "Haushalt gelöscht",
  "code.regenerate": "Code neu erzeugt",
  "rsvp.submit": "Zusage gespeichert",
  "rsvp.admin_update": "Zusage durch Admin geändert",
  "guest.create": "Person angelegt",
  "guest.update": "Person geändert",
  "guest.delete": "Person gelöscht",
  "photo.approve": "Foto freigegeben",
  "photo.reject": "Foto abgelehnt",
  "photo.delete": "Foto gelöscht",
  "photo.upload": "Foto hochgeladen",
  "photo.update": "Foto beschriftet",
  "photo.reset": "Foto wieder auf „ausstehend“ gesetzt",
  "settings.hero_photo": "Paarfoto festgelegt",
  "post.create": "Artikel angelegt",
  "post.update": "Artikel geändert",
  "post.delete": "Artikel gelöscht",
  "settings.update": "Einstellungen geändert",
  "page.update": "Seite geändert",
  "event.create": "Programmpunkt angelegt",
  "event.update": "Programmpunkt geändert",
  "event.delete": "Programmpunkt gelöscht",
  "export.download": "Export heruntergeladen",
  "export.household": "Auskunft für einen Haushalt erstellt",
  "retention.purge_planning": "Planungsdaten gelöscht",
  "retention.purge_media": "Fotos & Blog gelöscht",
};

export function auditActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export async function getRecentAuditEntries(db: Database, limit = 10): Promise<AuditEntryView[]> {
  const rows = await db
    .select({
      id: auditLog.id,
      createdAt: auditLog.createdAt,
      actor: auditLog.actor,
      action: auditLog.action,
      entity: auditLog.entity,
      entityId: auditLog.entityId,
    })
    .from(auditLog)
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(Math.min(Math.max(1, limit), 100));

  const ids = (prefix: string) =>
    [...new Set(rows.map((r) => r.actor).filter((a) => a.startsWith(prefix)).map((a) => Number(a.slice(prefix.length))))].filter(
      (n) => Number.isInteger(n) && n > 0,
    );
  const adminIds = ids("admin:");
  const householdIds = ids("household:");
  const [adminRows, householdRows] = await Promise.all([
    adminIds.length ? db.select({ id: admins.id, name: admins.name }).from(admins).where(inArray(admins.id, adminIds)) : [],
    householdIds.length
      ? db
          .select({ id: households.id, name: households.displayName })
          .from(households)
          .where(inArray(households.id, householdIds))
      : [],
  ]);
  const adminNames = new Map(adminRows.map((a) => [a.id, a.name]));
  const householdNames = new Map(householdRows.map((h) => [h.id, h.name]));

  const actorLabel = (actor: string): string => {
    if (actor === "system") return "System";
    const [kind, raw] = actor.split(":");
    const id = Number(raw);
    if (kind === "admin") return adminNames.get(id) ?? "Gelöschter Admin";
    if (kind === "household") return householdNames.get(id) ?? "Gelöschter Haushalt";
    return actor;
  };

  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    action: r.action,
    actionLabel: auditActionLabel(r.action),
    actorLabel: actorLabel(r.actor),
    entity: r.entity,
    entityId: r.entityId,
  }));
}

// ---------------------------------------------------------------------------
// Login-Bremse (Grenzwerte aus src/lib/auth/rate-limit.ts)
// ---------------------------------------------------------------------------
export interface LoginBrakeStatus {
  kind: LoginKind;
  /** Fehlversuche aller IPs in den letzten 15 min. */
  recentFailures: number;
  slowdownAt: number;
  blockAt: number;
  /** „normal“ | „gebremst“ (Verzögerung) | „gesperrt“ (keine neuen Logins). */
  state: "normal" | "gebremst" | "gesperrt";
  /** Höchste Zahl Fehlversuche in einem 15-min-Fenster der letzten 24 h. */
  peakLast24h: number;
  /** War die globale Sperre in den letzten 24 h irgendwann aktiv? (SECURITY.md §3) */
  blockedInLast24h: boolean;
}

const WINDOW_MS = RATE_LIMIT_WINDOW_SECONDS * 1000;

/** Größte Zahl von Zeitpunkten in einem gleitenden Fenster (Eingabe aufsteigend sortiert). */
export function maxInSlidingWindow(sortedMs: readonly number[], windowMs: number): number {
  let best = 0;
  let start = 0;
  for (let end = 0; end < sortedMs.length; end++) {
    while (sortedMs[end] - sortedMs[start] >= windowMs) start++;
    best = Math.max(best, end - start + 1);
  }
  return best;
}

export async function getLoginBrakeStatus(
  db: Database,
  kind: LoginKind = "guest",
  now: Date = new Date(),
): Promise<LoginBrakeStatus> {
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const rows = await db
    .select({ createdAt: loginAttempts.createdAt })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.scope, kind), eq(loginAttempts.success, false), gte(loginAttempts.createdAt, since24h)))
    .orderBy(asc(loginAttempts.createdAt));
  const times = rows.map((r) => Date.parse(r.createdAt)).filter((t) => Number.isFinite(t));
  const windowStart = now.getTime() - WINDOW_MS;
  const recentFailures = times.filter((t) => t >= windowStart).length;
  const limits = RATE_LIMITS[kind];
  const peakLast24h = maxInSlidingWindow(times, WINDOW_MS);
  return {
    kind,
    recentFailures,
    slowdownAt: limits.globalSlowdown,
    blockAt: limits.globalBlock,
    state:
      recentFailures >= limits.globalBlock ? "gesperrt" : recentFailures >= limits.globalSlowdown ? "gebremst" : "normal",
    peakLast24h,
    blockedInLast24h: peakLast24h >= limits.globalBlock,
  };
}
