/**
 * Datenbankschema (Drizzle ORM, SQLite/libSQL) – Hochzeitswebsite.
 * Verantwortlich: Data Scientist. Doku: docs/DATENMODELL.md, Anforderungen: docs/PLAN.md.
 *
 * Konventionen:
 * - Zeitstempel als ISO-8601-Text in UTC mit Millisekunden („2027-06-12T12:00:00.000Z“).
 *   Lexikografischer Vergleich = chronologischer Vergleich (alle Werte im selben Format).
 * - Wahrheitswerte als INTEGER 0/1 (`mode: "boolean"`).
 * - Aufzählungen als TEXT + CHECK-Constraint; die erlaubten Werte stehen als Konstanten unten
 *   und werden auch für zod-Schemas wiederverwendet.
 * - Jede Änderung braucht eine neue Migration: `npm run db:generate`.
 */
import { relations, sql, type SQL } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// ---------------------------------------------------------------------------
// Aufzählungen (Single Source of Truth für DB-CHECKs und zod)
// ---------------------------------------------------------------------------
export const DIET_OPTIONS = ["standard", "vegetarisch", "vegan", "pescetarisch", "kinder"] as const;
export type Diet = (typeof DIET_OPTIONS)[number];

export const RSVP_STATUSES = ["offen", "zugesagt", "abgesagt"] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];

export const POST_STATUSES = ["entwurf", "veröffentlicht"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const PHOTO_STATUSES = ["ausstehend", "freigegeben", "abgelehnt"] as const;
export type PhotoStatus = (typeof PHOTO_STATUSES)[number];

/** Wer etwas verfasst/hochgeladen hat bzw. wem eine Sitzung gehört. */
export const SUBJECT_KINDS = ["admin", "household"] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];

export const LOGIN_SCOPES = ["guest", "admin"] as const;
export type LoginScope = (typeof LOGIN_SCOPES)[number];

/** Seiten mit festen Slugs, die die App erwartet (weitere sind möglich). */
export const PAGE_SLUGS = ["home", "location", "datenschutz", "impressum"] as const;
export type PageSlug = (typeof PAGE_SLUGS)[number];

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------
/** Aktueller Zeitpunkt als ISO-Text in UTC – identisch zu `new Date().toISOString()`. */
const nowIso = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

const createdAt = () => text("created_at").notNull().default(nowIso);
const updatedAt = () =>
  text("updated_at")
    .notNull()
    .default(nowIso)
    .$onUpdateFn(() => new Date().toISOString());

/** `spalte IN ('a','b',…)` für CHECK-Constraints. */
function inList(column: AnySQLiteColumn, values: readonly string[]): SQL {
  return sql`${column} in (${sql.join(
    values.map((v) => sql.raw(`'${v.replaceAll("'", "''")}'`)),
    sql`, `,
  )})`;
}

const isBool = (column: AnySQLiteColumn) => sql`${column} in (0, 1)`;

// ---------------------------------------------------------------------------
// Admins
// ---------------------------------------------------------------------------
/** Brautpaar, Trauzeuge, Trauzeugin – jede Person mit eigenem Passwort (scrypt-Hash). */
export const admins = sqliteTable(
  "admins",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    lastLoginAt: text("last_login_at"),
  },
  (t) => [
    uniqueIndex("admins_name_unique").on(sql`lower(${t.name})`),
    check("admins_name_not_empty", sql`length(trim(${t.name})) > 0`),
    check("admins_disabled_bool", isBool(t.disabled)),
  ],
);

// ---------------------------------------------------------------------------
// Haushalte (Einladung = Login-Einheit, nur Gäste)
// ---------------------------------------------------------------------------
export const households = sqliteTable(
  "households",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** z. B. „Familie Müller“ – Anrede auf der Website und dem Druckbogen. */
    displayName: text("display_name").notNull(),
    /** HMAC-SHA256 (hex) des normalisierten Gast-Codes, siehe src/lib/auth/codes.ts. */
    codeHash: text("code_hash").notNull().unique(),
    /** Optionaler Erkennungshinweis für Admins (z. B. letzte 2 Ziffern), nie der ganze Code. */
    codeHint: text("code_hint"),
    /** Verschlüsselter Klartext-Code für den QR-Druckbogen (Format liefert Security). */
    encryptedCode: text("encrypted_code"),
    canPost: integer("can_post", { mode: "boolean" }).notNull().default(false),
    canUpload: integer("can_upload", { mode: "boolean" }).notNull().default(false),
    /** Maximale Zahl zusätzlicher Begleitpersonen (guests.is_companion = 1). */
    maxCompanions: integer("max_companions").notNull().default(0),
    childrenAllowed: integer("children_allowed", { mode: "boolean" }).notNull().default(false),
    /** Interne Notiz der Admins (für Gäste unsichtbar). */
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Optimistische Sperre für Admin-Bearbeitungen (bei jedem Update +1). */
    version: integer("version").notNull().default(1),
  },
  (t) => [
    check("households_name_not_empty", sql`length(trim(${t.displayName})) > 0`),
    check("households_max_companions_range", sql`${t.maxCompanions} between 0 and 20`),
    check("households_can_post_bool", isBool(t.canPost)),
    check("households_can_upload_bool", isBool(t.canUpload)),
    check("households_children_allowed_bool", isBool(t.childrenAllowed)),
    check("households_version_positive", sql`${t.version} >= 1`),
  ],
);

// ---------------------------------------------------------------------------
// Gäste (Personen eines Haushalts)
// ---------------------------------------------------------------------------
export const guests = sqliteTable(
  "guests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull().default(""),
    isChild: integer("is_child", { mode: "boolean" }).notNull().default(false),
    /** Begleitperson, die nicht namentlich eingeladen war (zählt gegen max_companions). */
    isCompanion: integer("is_companion", { mode: "boolean" }).notNull().default(false),
    /**
     * true = vom Haushalt selbst im Zusageformular angelegt (Begleitung/Kind). Nur solche
     * Personen darf der Gast wieder entfernen; vom Admin angelegte Personen nicht.
     * (Bewusst ohne CHECK: ein CHECK würde beim Nachrüsten einen Tabellen-Neuaufbau erzwingen.)
     */
    addedByHousehold: integer("added_by_household", { mode: "boolean" }).notNull().default(false),
    diet: text("diet", { enum: DIET_OPTIONS }).notNull().default("standard"),
    /** Allergien/Unverträglichkeiten als Freitext (leer = keine). */
    allergies: text("allergies"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("guests_household_idx").on(t.householdId, t.sortOrder),
    check("guests_first_name_not_empty", sql`length(trim(${t.firstName})) > 0`),
    check("guests_diet_valid", inList(t.diet, DIET_OPTIONS)),
    check("guests_is_child_bool", isBool(t.isChild)),
    check("guests_is_companion_bool", isBool(t.isCompanion)),
  ],
);

// ---------------------------------------------------------------------------
// Programmpunkte
// ---------------------------------------------------------------------------
export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    /** ISO-8601 (UTC). Anzeige in Europe/Berlin übernimmt die App. */
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at"),
    locationName: text("location_name"),
    address: text("address"),
    /** Markdown. */
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    /** false = reiner Info-Punkt ohne Zusage (z. B. „Sektempfang“). */
    rsvpEnabled: integer("rsvp_enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("events_order_idx").on(t.sortOrder, t.startsAt),
    check("events_title_not_empty", sql`length(trim(${t.title})) > 0`),
    check("events_ends_after_start", sql`${t.endsAt} is null or ${t.endsAt} >= ${t.startsAt}`),
    check("events_rsvp_enabled_bool", isBool(t.rsvpEnabled)),
  ],
);

/** Einladung: welcher Haushalt ist zu welchem Programmpunkt eingeladen. */
export const householdEvents = sqliteTable(
  "household_events",
  {
    householdId: integer("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.eventId] }),
    index("household_events_event_idx").on(t.eventId),
  ],
);

// ---------------------------------------------------------------------------
// Sitzungen (vor rsvps definiert, weil rsvps darauf verweist)
// ---------------------------------------------------------------------------
export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 (hex) des Cookie-Tokens – das Token selbst wird nie gespeichert. */
    id: text("id").primaryKey(),
    subjectKind: text("subject_kind", { enum: SUBJECT_KINDS }).notNull(),
    householdId: integer("household_id").references(() => households.id, { onDelete: "cascade" }),
    adminId: integer("admin_id").references(() => admins.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: text("expires_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull().default(nowIso),
    /** Gekürzter User-Agent (max. 200 Zeichen), nur zur Anzeige „angemeldete Geräte“. */
    userAgent: text("user_agent"),
  },
  (t) => [
    index("sessions_household_idx").on(t.householdId),
    index("sessions_admin_idx").on(t.adminId),
    index("sessions_expires_idx").on(t.expiresAt),
    check("sessions_subject_kind_valid", inList(t.subjectKind, SUBJECT_KINDS)),
    check(
      "sessions_subject_consistent",
      sql`(${t.subjectKind} = 'household' and ${t.householdId} is not null and ${t.adminId} is null)
        or (${t.subjectKind} = 'admin' and ${t.adminId} is not null and ${t.householdId} is null)`,
    ),
    check("sessions_user_agent_length", sql`${t.userAgent} is null or length(${t.userAgent}) <= 200`),
  ],
);

// ---------------------------------------------------------------------------
// Zusagen
// ---------------------------------------------------------------------------
/**
 * Zusage pro Person × Programmpunkt. Fehlende Zeile = „offen“.
 * Ob die Person zum Programmpunkt eingeladen ist, prüft die App (über household_events);
 * Statistiken zählen nur eingeladene Kombinationen.
 */
export const rsvps = sqliteTable(
  "rsvps",
  {
    guestId: integer("guest_id")
      .notNull()
      .references(() => guests.id, { onDelete: "cascade" }),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    status: text("status", { enum: RSVP_STATUSES }).notNull().default("offen"),
    updatedAt: updatedAt(),
    /** Sitzung, die zuletzt geändert hat (null nach Abmeldung/Ablauf oder bei Admin-Seed). */
    updatedBySession: text("updated_by_session").references(() => sessions.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    primaryKey({ columns: [t.guestId, t.eventId] }),
    index("rsvps_event_status_idx").on(t.eventId, t.status),
    check("rsvps_status_valid", inList(t.status, RSVP_STATUSES)),
  ],
);

/** Antwort eines Haushalts als Ganzes: Freitext + Zeitpunkt + Versionszähler (Logik-Regel 6). */
export const householdResponses = sqliteTable(
  "household_responses",
  {
    householdId: integer("household_id")
      .primaryKey()
      .references(() => households.id, { onDelete: "cascade" }),
    message: text("message"),
    /** Erstes Absenden des Zusageformulars; null = noch nie abgeschickt. */
    submittedAt: text("submitted_at"),
    /**
     * Zeitpunkt der Einwilligung (Art. 9 DSGVO) in die Verarbeitung der Allergie-Angaben –
     * eine Einwilligung pro Haushalt; Pflicht, sobald irgendeine Allergie eingetragen ist.
     * null = keine Einwilligung (dann dürfen im Haushalt keine Allergien gespeichert sein).
     */
    allergyConsentAt: text("allergy_consent_at"),
    updatedAt: updatedAt(),
    /** Wird bei jedem Speichern der Zusage +1 gesetzt; das Formular sendet die gelesene Version mit. */
    version: integer("version").notNull().default(1),
  },
  (t) => [
    check("household_responses_version_positive", sql`${t.version} >= 1`),
    check(
      "household_responses_message_length",
      sql`${t.message} is null or length(${t.message}) <= 4000`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------
export const photos = sqliteTable(
  "photos",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Pfad im privaten Vercel-Blob-Store (Bild in voller, verkleinerter Auflösung). */
    blobPathname: text("blob_pathname").notNull().unique(),
    thumbPathname: text("thumb_pathname"),
    width: integer("width"),
    height: integer("height"),
    /** Größe der gespeicherten Hauptdatei in Bytes. */
    bytes: integer("bytes").notNull(),
    /** Größe der Vorschaudatei in Bytes (zählt zum Speicherverbrauch). */
    thumbBytes: integer("thumb_bytes").notNull().default(0),
    contentType: text("content_type").notNull(),
    caption: text("caption"),
    album: text("album"),
    uploaderKind: text("uploader_kind", { enum: SUBJECT_KINDS }).notNull(),
    uploaderAdminId: integer("uploader_admin_id").references(() => admins.id, {
      onDelete: "set null",
    }),
    uploaderHouseholdId: integer("uploader_household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    status: text("status", { enum: PHOTO_STATUSES }).notNull().default("ausstehend"),
    reviewedAt: text("reviewed_at"),
    reviewedByAdminId: integer("reviewed_by_admin_id").references(() => admins.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    index("photos_status_created_idx").on(t.status, t.createdAt),
    index("photos_album_idx").on(t.album),
    index("photos_uploader_household_idx").on(t.uploaderHouseholdId),
    check("photos_status_valid", inList(t.status, PHOTO_STATUSES)),
    check("photos_uploader_kind_valid", inList(t.uploaderKind, SUBJECT_KINDS)),
    check("photos_bytes_non_negative", sql`${t.bytes} >= 0 and ${t.thumbBytes} >= 0`),
    check("photos_content_type_image", sql`${t.contentType} like 'image/%'`),
    check(
      "photos_dimensions_positive",
      sql`(${t.width} is null or ${t.width} > 0) and (${t.height} is null or ${t.height} > 0)`,
    ),
    // Uploader-Spalte muss zur Art passen (darf nach Löschung des Uploaders null sein).
    check(
      "photos_uploader_consistent",
      sql`(${t.uploaderKind} = 'admin' and ${t.uploaderHouseholdId} is null)
        or (${t.uploaderKind} = 'household' and ${t.uploaderAdminId} is null)`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Blog
// ---------------------------------------------------------------------------
export const posts = sqliteTable(
  "posts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    /** URL-Teil, nur a–z, 0–9 und Bindestriche. */
    slug: text("slug").notNull().unique(),
    excerpt: text("excerpt"),
    bodyMd: text("body_md").notNull().default(""),
    coverPhotoId: integer("cover_photo_id").references(() => photos.id, { onDelete: "set null" }),
    authorKind: text("author_kind", { enum: SUBJECT_KINDS }).notNull(),
    authorAdminId: integer("author_admin_id").references(() => admins.id, { onDelete: "set null" }),
    authorHouseholdId: integer("author_household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    status: text("status", { enum: POST_STATUSES }).notNull().default("entwurf"),
    publishedAt: text("published_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("posts_status_published_idx").on(t.status, t.publishedAt),
    index("posts_author_household_idx").on(t.authorHouseholdId),
    check("posts_title_not_empty", sql`length(trim(${t.title})) > 0`),
    check("posts_slug_format", sql`${t.slug} <> '' and ${t.slug} not glob '*[^a-z0-9-]*'`),
    check("posts_status_valid", inList(t.status, POST_STATUSES)),
    check("posts_author_kind_valid", inList(t.authorKind, SUBJECT_KINDS)),
    check(
      "posts_author_consistent",
      sql`(${t.authorKind} = 'admin' and ${t.authorHouseholdId} is null)
        or (${t.authorKind} = 'household' and ${t.authorAdminId} is null)`,
    ),
    check(
      "posts_published_has_date",
      sql`${t.status} <> 'veröffentlicht' or ${t.publishedAt} is not null`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Inhalte & Einstellungen
// ---------------------------------------------------------------------------
/** Editierbare Seiten (Markdown). Feste Slugs: siehe PAGE_SLUGS. */
export const pages = sqliteTable(
  "pages",
  {
    slug: text("slug").primaryKey(),
    title: text("title").notNull(),
    bodyMd: text("body_md").notNull().default(""),
    updatedAt: updatedAt(),
  },
  (t) => [check("pages_slug_format", sql`${t.slug} <> '' and ${t.slug} not glob '*[^a-z0-9-]*'`)],
);

/**
 * Schlüssel/Wert-Einstellungen. Werte sind Text; Schlüssel, Typen, Defaults und Validierung
 * stehen in src/db/settings-keys.ts.
 */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Sicherheit & Protokoll
// ---------------------------------------------------------------------------
/** Login-Versuche für Rate-Limiting. IP nur gehasht; alte Zeilen regelmäßig löschen. */
export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ipHash: text("ip_hash").notNull(),
    scope: text("scope", { enum: LOGIN_SCOPES }).notNull(),
    success: integer("success", { mode: "boolean" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("login_attempts_ip_created_idx").on(t.ipHash, t.createdAt),
    // für die globale Bremse („Fehlversuche aller IPs in den letzten 15 min“)
    index("login_attempts_scope_created_idx").on(t.scope, t.createdAt),
    check("login_attempts_scope_valid", inList(t.scope, LOGIN_SCOPES)),
    check("login_attempts_success_bool", isBool(t.success)),
  ],
);

/** Protokoll sicherheits- und datenrelevanter Aktionen (wer hat was wann geändert). */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** z. B. „admin:3“, „household:12“, „system“. */
    actor: text("actor").notNull(),
    /** z. B. „household.create“, „code.regenerate“, „photo.approve“. */
    action: text("action").notNull(),
    entity: text("entity"),
    entityId: text("entity_id"),
    /** JSON – niemals Klartext-Codes, Passwörter oder Tokens. */
    details: text("details", { mode: "json" }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_log_created_idx").on(t.createdAt),
    index("audit_log_entity_idx").on(t.entity, t.entityId),
    check("audit_log_details_json", sql`${t.details} is null or json_valid(${t.details})`),
  ],
);

// ---------------------------------------------------------------------------
// Relationen (für db.query.*)
// ---------------------------------------------------------------------------
export const adminsRelations = relations(admins, ({ many }) => ({
  sessions: many(sessions),
  posts: many(posts),
  photos: many(photos, { relationName: "photoUploaderAdmin" }),
  reviewedPhotos: many(photos, { relationName: "photoReviewer" }),
}));

export const householdsRelations = relations(households, ({ many, one }) => ({
  guests: many(guests),
  invitations: many(householdEvents),
  response: one(householdResponses),
  sessions: many(sessions),
  posts: many(posts),
  photos: many(photos),
}));

export const guestsRelations = relations(guests, ({ one, many }) => ({
  household: one(households, { fields: [guests.householdId], references: [households.id] }),
  rsvps: many(rsvps),
}));

export const eventsRelations = relations(events, ({ many }) => ({
  invitations: many(householdEvents),
  rsvps: many(rsvps),
}));

export const householdEventsRelations = relations(householdEvents, ({ one }) => ({
  household: one(households, {
    fields: [householdEvents.householdId],
    references: [households.id],
  }),
  event: one(events, { fields: [householdEvents.eventId], references: [events.id] }),
}));

export const rsvpsRelations = relations(rsvps, ({ one }) => ({
  guest: one(guests, { fields: [rsvps.guestId], references: [guests.id] }),
  event: one(events, { fields: [rsvps.eventId], references: [events.id] }),
}));

export const householdResponsesRelations = relations(householdResponses, ({ one }) => ({
  household: one(households, {
    fields: [householdResponses.householdId],
    references: [households.id],
  }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  household: one(households, { fields: [sessions.householdId], references: [households.id] }),
  admin: one(admins, { fields: [sessions.adminId], references: [admins.id] }),
}));

export const postsRelations = relations(posts, ({ one }) => ({
  coverPhoto: one(photos, { fields: [posts.coverPhotoId], references: [photos.id] }),
  authorAdmin: one(admins, { fields: [posts.authorAdminId], references: [admins.id] }),
  authorHousehold: one(households, {
    fields: [posts.authorHouseholdId],
    references: [households.id],
  }),
}));

export const photosRelations = relations(photos, ({ one }) => ({
  uploaderAdmin: one(admins, {
    fields: [photos.uploaderAdminId],
    references: [admins.id],
    relationName: "photoUploaderAdmin",
  }),
  uploaderHousehold: one(households, {
    fields: [photos.uploaderHouseholdId],
    references: [households.id],
  }),
  reviewedBy: one(admins, {
    fields: [photos.reviewedByAdminId],
    references: [admins.id],
    relationName: "photoReviewer",
  }),
}));

// ---------------------------------------------------------------------------
// Typen
// ---------------------------------------------------------------------------
export type Admin = typeof admins.$inferSelect;
export type NewAdmin = typeof admins.$inferInsert;
export type Household = typeof households.$inferSelect;
export type NewHousehold = typeof households.$inferInsert;
export type Guest = typeof guests.$inferSelect;
export type NewGuest = typeof guests.$inferInsert;
export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;
export type HouseholdEvent = typeof householdEvents.$inferSelect;
export type NewHouseholdEvent = typeof householdEvents.$inferInsert;
export type Rsvp = typeof rsvps.$inferSelect;
export type NewRsvp = typeof rsvps.$inferInsert;
export type HouseholdResponse = typeof householdResponses.$inferSelect;
export type NewHouseholdResponse = typeof householdResponses.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
export type Photo = typeof photos.$inferSelect;
export type NewPhoto = typeof photos.$inferInsert;
export type Post = typeof posts.$inferSelect;
export type NewPost = typeof posts.$inferInsert;
export type Page = typeof pages.$inferSelect;
export type NewPage = typeof pages.$inferInsert;
export type Setting = typeof settings.$inferSelect;
export type NewSetting = typeof settings.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type NewLoginAttempt = typeof loginAttempts.$inferInsert;
export type AuditLogEntry = typeof auditLog.$inferSelect;
export type NewAuditLogEntry = typeof auditLog.$inferInsert;
