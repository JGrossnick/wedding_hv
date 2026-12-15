/**
 * Lesezugriffe auf geteilte Inhalte (Einstellungen, Seiten, Blog, Programm, Fotos).
 *
 * Muster (SECURITY.md §7 Regel 3, Next-Doku „authentication-with-cache-components“ Step 4):
 * Die EXPORTIERTEN Funktionen prüfen zuerst die Sitzung über die DAL; erst danach rufen sie
 * NICHT exportierte `'use cache'`-Funktionen. Ausnahme: `getPublicPage` (nur Datenschutz/
 * Impressum – öffentlich laut A1).
 * Jede `'use cache'`-Funktion bekommt als erstes Argument `cacheGuardKey()` und prüft ihn mit
 * `assertCacheGuard()` – sonst wäre sie über ihre interne Server-Referenz-ID ohne Sitzung
 * aufrufbar (Audit Phase 3, F1; src/lib/cache-guard.ts).
 *
 * Cache-Tags: Admin-Actions (Phase 2b) MÜSSEN nach Änderungen `updateTag(CONTENT_TAGS.x)` rufen.
 * Sicherheitsnetz: `cacheLife("minutes")` (spätestens nach ~1 min neu berechnet).
 * Zusagen, Allergien, Essenswünsche, Haushaltsdaten werden NIE gecacht (siehe src/lib/rsvp/).
 */
import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db/client";
import { events, householdEvents, pages, photos, posts, settings } from "@/db/schema";
import { coupleNames, resolveSettings, type Settings } from "@/db/settings-keys";
import { assertCacheGuard, cacheGuardKey } from "./cache-guard";
import { requireViewer, type Viewer } from "./dal";

export const CONTENT_TAGS = {
  settings: "settings",
  pages: "pages",
  posts: "posts",
  events: "events",
} as const;

// ---------------------------------------------------------------------------
// Einstellungen
// ---------------------------------------------------------------------------
/** Ungecacht – für Server Actions mit fachlichen Regeln (z. B. Zusage-Frist). */
export async function loadSettingsFresh(): Promise<Settings> {
  const rows = await db.select({ key: settings.key, value: settings.value }).from(settings);
  return resolveSettings(rows).settings;
}

async function cachedSettings(guard: string): Promise<Settings> {
  "use cache";
  assertCacheGuard(guard);
  cacheTag(CONTENT_TAGS.settings);
  cacheLife("minutes");
  return loadSettingsFresh();
}

export type SiteInfo = {
  coupleNames: string;
  siteTitle: string;
  weddingDate: string;
  weddingPlace: string;
  rsvpDeadline: string;
  contactEmail: string;
  photoUploadsEnabled: boolean;
  /** Paarfoto für den Torbogen (0 = keins). Anzeige nur, wenn freigegeben. */
  heroPhotoId: number;
};

/** Anzeige-Infos (Namen, Datum, Ort, Frist) – nur mit Sitzung. */
export async function getSiteInfo(): Promise<SiteInfo> {
  await requireViewer();
  const s = await cachedSettings(cacheGuardKey());
  return {
    coupleNames: coupleNames(s),
    siteTitle: s.site_title,
    weddingDate: s.wedding_date,
    weddingPlace: s.wedding_place,
    rsvpDeadline: s.rsvp_deadline,
    contactEmail: s.contact_email,
    photoUploadsEnabled: s.photo_uploads_enabled,
    heroPhotoId: s.hero_photo_id,
  };
}

// ---------------------------------------------------------------------------
// Seiten
// ---------------------------------------------------------------------------
export type PageContent = { slug: string; title: string; bodyMd: string };

async function cachedPage(guard: string, slug: string): Promise<PageContent | null> {
  "use cache";
  assertCacheGuard(guard);
  cacheTag(CONTENT_TAGS.pages);
  cacheLife("minutes");
  const row = await db
    .select({ slug: pages.slug, title: pages.title, bodyMd: pages.bodyMd })
    .from(pages)
    .where(eq(pages.slug, slug))
    .get();
  return row ?? null;
}

/** Öffentliche Seiten (A1): nur Datenschutz und Impressum. */
export async function getPublicPage(slug: "datenschutz" | "impressum"): Promise<PageContent | null> {
  return cachedPage(cacheGuardKey(), slug);
}

/** Geschützte Seiten (z. B. „home“, „location“). */
export async function getPage(slug: string): Promise<PageContent | null> {
  await requireViewer();
  return cachedPage(cacheGuardKey(), slug);
}

// ---------------------------------------------------------------------------
// Blog
// ---------------------------------------------------------------------------
export type PostSummary = { slug: string; title: string; excerpt: string | null; publishedAt: string; coverPhotoId: number | null };
export type PostDetail = PostSummary & { bodyMd: string };

const PUBLISHED = "veröffentlicht" as const;

async function cachedPublishedPosts(guard: string, limit: number): Promise<PostSummary[]> {
  "use cache";
  assertCacheGuard(guard);
  cacheTag(CONTENT_TAGS.posts);
  cacheLife("minutes");
  const rows = await db
    .select({
      slug: posts.slug,
      title: posts.title,
      excerpt: posts.excerpt,
      publishedAt: posts.publishedAt,
      coverPhotoId: posts.coverPhotoId,
    })
    .from(posts)
    .where(eq(posts.status, PUBLISHED))
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(limit);
  return rows.map((r) => ({ ...r, publishedAt: r.publishedAt ?? "" }));
}

async function cachedPublishedPost(guard: string, slug: string): Promise<PostDetail | null> {
  "use cache";
  assertCacheGuard(guard);
  cacheTag(CONTENT_TAGS.posts);
  cacheLife("minutes");
  const row = await db
    .select({
      slug: posts.slug,
      title: posts.title,
      excerpt: posts.excerpt,
      publishedAt: posts.publishedAt,
      coverPhotoId: posts.coverPhotoId,
      bodyMd: posts.bodyMd,
    })
    .from(posts)
    .where(and(eq(posts.slug, slug), eq(posts.status, PUBLISHED)))
    .get();
  return row ? { ...row, publishedAt: row.publishedAt ?? "" } : null;
}

export async function getPublishedPosts(limit = 50): Promise<PostSummary[]> {
  await requireViewer();
  return cachedPublishedPosts(cacheGuardKey(), Math.min(Math.max(1, limit), 200));
}

export async function getPublishedPost(slug: string): Promise<PostDetail | null> {
  await requireViewer();
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
  return cachedPublishedPost(cacheGuardKey(), slug);
}

// ---------------------------------------------------------------------------
// Programmpunkte
// ---------------------------------------------------------------------------
export type ProgramEvent = {
  id: number;
  title: string;
  startsAt: string;
  endsAt: string | null;
  locationName: string | null;
  address: string | null;
  description: string | null;
  rsvpEnabled: boolean;
};

async function cachedAllEvents(guard: string): Promise<ProgramEvent[]> {
  "use cache";
  assertCacheGuard(guard);
  cacheTag(CONTENT_TAGS.events);
  cacheLife("minutes");
  return db
    .select({
      id: events.id,
      title: events.title,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      locationName: events.locationName,
      address: events.address,
      description: events.description,
      rsvpEnabled: events.rsvpEnabled,
    })
    .from(events)
    .orderBy(asc(events.sortOrder), asc(events.startsAt), asc(events.id));
}

/**
 * Programmpunkte, die der Viewer sehen darf: Gäste nur die, zu denen ihr Haushalt eingeladen
 * ist (Einladungen werden frisch gelesen); Admins alle.
 */
export async function getProgramForViewer(viewer?: Viewer): Promise<ProgramEvent[]> {
  const v = viewer ?? (await requireViewer());
  const all = await cachedAllEvents(cacheGuardKey());
  if (v.kind === "admin") return all;
  const invited = await db
    .select({ eventId: householdEvents.eventId })
    .from(householdEvents)
    .where(eq(householdEvents.householdId, v.householdId));
  const ids = new Set(invited.map((i) => i.eventId));
  return all.filter((e) => ids.has(e.id));
}

// ---------------------------------------------------------------------------
// Fotos (nur Metadaten; Auslieferung über /api/fotos/[id])
// ---------------------------------------------------------------------------
export type PhotoSummary = { id: number; caption: string | null; album: string | null };

/** Freigegebene Fotos (für alle mit Sitzung). Ungecacht – Moderation wirkt sofort. */
export async function getApprovedPhotos(limit = 200): Promise<PhotoSummary[]> {
  await requireViewer();
  return db
    .select({ id: photos.id, caption: photos.caption, album: photos.album })
    .from(photos)
    .where(eq(photos.status, "freigegeben"))
    .orderBy(desc(photos.createdAt), desc(photos.id))
    .limit(limit);
}

/** Prüft, ob Titelbilder freigegeben sind (sonst nicht anzeigen). */
export async function filterApprovedPhotoIds(ids: number[]): Promise<Set<number>> {
  await requireViewer();
  if (ids.length === 0) return new Set();
  const rows = await db
    .select({ id: photos.id })
    .from(photos)
    .where(and(inArray(photos.id, ids), eq(photos.status, "freigegeben")));
  return new Set(rows.map((r) => r.id));
}
