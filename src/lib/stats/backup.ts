/**
 * Vollständige Sicherung (`backup.json`) und Auskunft pro Haushalt (DSGVO Art. 15).
 *
 * Bewusst NICHT in der Sicherung (siehe docs/DATENMODELL.md „Export & Sicherung“):
 * - `sessions`: Anmelde-Sitzungen sind kurzlebig und an Cookies gebunden; eine wiederhergestellte
 *   Sitzung wäre nutzlos oder – schlimmer – ein gültiger Zugang aus einer alten Datei.
 * - `login_attempts`: IP-Pseudonyme, nur 24 h für das Rate-Limit gedacht (Datensparsamkeit).
 * - `admins.password_hash`: Ein Passwort-Hash in einer heruntergeladenen Datei kann offline
 *   angegriffen werden. Nach einer Wiederherstellung setzen Admins ihr Passwort neu.
 * - `households.code_hash` und `households.encrypted_code`: Mit dem Hash (+ Pepper) bzw. dem
 *   verschlüsselten Code ließen sich Gast-Zugänge prüfen oder entschlüsseln. Nach einer
 *   Wiederherstellung werden Codes neu erzeugt und neu gedruckt (`code_hint` bleibt zur Zuordnung).
 * - `rsvps.updated_by_session`: verweist auf Sitzungen, die nicht mitgesichert werden.
 *
 * Reine Funktionen mit `db` als Parameter; Rechteprüfung macht der Aufrufer (nur Admins).
 */
import { and, asc, eq, getTableColumns, inArray, or } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import {
  admins,
  auditLog,
  events,
  guests,
  householdEvents,
  householdResponses,
  households,
  pages,
  photos,
  posts,
  rsvps,
  sessions,
  settings,
} from "@/db/schema";
import type { Database } from "./queries";

export const BACKUP_FORMAT = "wedding_hv-backup";
export const BACKUP_VERSION = 1;

/** Spalten, die nie exportiert werden (Schlüssel = Drizzle-Feldname). */
export const EXCLUDED_COLUMNS = {
  admins: ["passwordHash"],
  households: ["codeHash", "encryptedCode"],
  rsvps: ["updatedBySession"],
} as const;

/** Tabellen, die nie exportiert werden. */
export const EXCLUDED_TABLES = ["sessions", "login_attempts"] as const;

function columnsWithout<T extends SQLiteTable>(table: T, omit: readonly string[]) {
  const all = getTableColumns(table) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(all).filter(([k]) => !omit.includes(k))) as ReturnType<
    typeof getTableColumns<T>
  >;
}

const adminColumns = () => columnsWithout(admins, EXCLUDED_COLUMNS.admins);
const householdColumns = () => columnsWithout(households, EXCLUDED_COLUMNS.households);
const rsvpColumns = () => columnsWithout(rsvps, EXCLUDED_COLUMNS.rsvps);

export async function buildBackup(db: Database, now: Date = new Date()) {
  const [
    adminRows,
    householdRows,
    guestRows,
    eventRows,
    householdEventRows,
    rsvpRows,
    responseRows,
    photoRows,
    postRows,
    pageRows,
    settingRows,
    auditRows,
  ] = await Promise.all([
    db.select(adminColumns()).from(admins).orderBy(asc(admins.id)),
    db.select(householdColumns()).from(households).orderBy(asc(households.id)),
    db.select().from(guests).orderBy(asc(guests.id)),
    db.select().from(events).orderBy(asc(events.id)),
    db.select().from(householdEvents).orderBy(asc(householdEvents.householdId), asc(householdEvents.eventId)),
    db.select(rsvpColumns()).from(rsvps).orderBy(asc(rsvps.guestId), asc(rsvps.eventId)),
    db.select().from(householdResponses).orderBy(asc(householdResponses.householdId)),
    db.select().from(photos).orderBy(asc(photos.id)),
    db.select().from(posts).orderBy(asc(posts.id)),
    db.select().from(pages).orderBy(asc(pages.slug)),
    db.select().from(settings).orderBy(asc(settings.key)),
    db.select().from(auditLog).orderBy(asc(auditLog.id)),
  ]);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: now.toISOString(),
    note:
      "Ohne Sitzungen, Login-Versuche, Passwort-Hashes und Gast-Codes. Nach einer Wiederherstellung " +
      "Admin-Passwörter neu setzen und Gast-Codes neu erzeugen. Fotodateien liegen im Blob-Store (blobPathname).",
    excluded: {
      tables: EXCLUDED_TABLES,
      columns: { admins: ["password_hash"], households: ["code_hash", "encrypted_code"], rsvps: ["updated_by_session"] },
    },
    tables: {
      admins: adminRows,
      households: householdRows,
      guests: guestRows,
      events: eventRows,
      household_events: householdEventRows,
      rsvps: rsvpRows,
      household_responses: responseRows,
      photos: photoRows,
      posts: postRows,
      pages: pageRows,
      settings: settingRows,
      audit_log: auditRows,
    },
  };
}

export type Backup = Awaited<ReturnType<typeof buildBackup>>;

/**
 * Auskunft für EINEN Haushalt (Art. 15 DSGVO) – alles, was zu diesem Haushalt gespeichert ist.
 * Ohne Code-Hash/verschlüsselten Code und ohne Sitzungs-IDs; Blob-Pfade werden nicht
 * herausgegeben (interne Speicherorte), Fotos erscheinen mit Metadaten.
 * Liefert null, wenn der Haushalt nicht existiert.
 */
export async function buildHouseholdExport(db: Database, householdId: number, now: Date = new Date()) {
  const household = await db
    .select({
      id: households.id,
      displayName: households.displayName,
      codeHint: households.codeHint,
      canPost: households.canPost,
      canUpload: households.canUpload,
      maxCompanions: households.maxCompanions,
      childrenAllowed: households.childrenAllowed,
      notes: households.notes,
      createdAt: households.createdAt,
      updatedAt: households.updatedAt,
    })
    .from(households)
    .where(eq(households.id, householdId))
    .get();
  if (!household) return null;

  const [guestRows, invitationRows, response, sessionRows, postRows, photoRows] = await Promise.all([
    db
      .select({
        id: guests.id,
        firstName: guests.firstName,
        lastName: guests.lastName,
        isChild: guests.isChild,
        isCompanion: guests.isCompanion,
        addedByHousehold: guests.addedByHousehold,
        diet: guests.diet,
        allergies: guests.allergies,
        createdAt: guests.createdAt,
        updatedAt: guests.updatedAt,
      })
      .from(guests)
      .where(eq(guests.householdId, householdId))
      .orderBy(asc(guests.sortOrder), asc(guests.id)),
    db
      .select({ eventId: events.id, title: events.title, startsAt: events.startsAt, invitedAt: householdEvents.createdAt })
      .from(householdEvents)
      .innerJoin(events, eq(events.id, householdEvents.eventId))
      .where(eq(householdEvents.householdId, householdId))
      .orderBy(asc(events.sortOrder), asc(events.startsAt)),
    db
      .select({
        message: householdResponses.message,
        submittedAt: householdResponses.submittedAt,
        allergyConsentAt: householdResponses.allergyConsentAt,
        updatedAt: householdResponses.updatedAt,
      })
      .from(householdResponses)
      .where(eq(householdResponses.householdId, householdId))
      .get(),
    db
      .select({
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
        expiresAt: sessions.expiresAt,
        userAgent: sessions.userAgent,
      })
      .from(sessions)
      .where(eq(sessions.householdId, householdId))
      .orderBy(asc(sessions.createdAt)),
    db
      .select({
        id: posts.id,
        title: posts.title,
        slug: posts.slug,
        excerpt: posts.excerpt,
        bodyMd: posts.bodyMd,
        status: posts.status,
        publishedAt: posts.publishedAt,
        createdAt: posts.createdAt,
        updatedAt: posts.updatedAt,
      })
      .from(posts)
      .where(eq(posts.authorHouseholdId, householdId))
      .orderBy(asc(posts.id)),
    db
      .select({
        id: photos.id,
        caption: photos.caption,
        album: photos.album,
        width: photos.width,
        height: photos.height,
        bytes: photos.bytes,
        contentType: photos.contentType,
        status: photos.status,
        createdAt: photos.createdAt,
      })
      .from(photos)
      .where(eq(photos.uploaderHouseholdId, householdId))
      .orderBy(asc(photos.id)),
  ]);

  const guestIds = guestRows.map((g) => g.id);
  const rsvpRows = guestIds.length
    ? await db
        .select({ guestId: rsvps.guestId, eventId: rsvps.eventId, eventTitle: events.title, status: rsvps.status, updatedAt: rsvps.updatedAt })
        .from(rsvps)
        .innerJoin(events, eq(events.id, rsvps.eventId))
        .where(inArray(rsvps.guestId, guestIds))
        .orderBy(asc(rsvps.guestId), asc(events.sortOrder))
    : [];

  const auditRows = await db
    .select({ createdAt: auditLog.createdAt, actor: auditLog.actor, action: auditLog.action, entity: auditLog.entity })
    .from(auditLog)
    .where(
      or(
        eq(auditLog.actor, `household:${householdId}`),
        // Einträge über diesen Haushalt (z. B. Code neu erzeugt)
        and(eq(auditLog.entity, "household"), eq(auditLog.entityId, String(householdId))),
      ),
    )
    .orderBy(asc(auditLog.id));

  return {
    format: "wedding_hv-auskunft",
    version: 1,
    createdAt: now.toISOString(),
    note: "Alle zu diesem Haushalt gespeicherten Daten (Art. 15 DSGVO). Zugangscodes werden nur als Hash gespeichert und sind deshalb nicht enthalten.",
    household,
    guests: guestRows,
    invitations: invitationRows,
    rsvps: rsvpRows,
    response: response ?? null,
    sessions: sessionRows,
    posts: postRows,
    photos: photoRows,
    auditLog: auditRows,
  };
}
