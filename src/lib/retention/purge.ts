/**
 * Lösch-Funktionen für die Löschfristen (docs/DATENSCHUTZ-ENTWURF.md D2, PLAN §8).
 *
 * Nur nach bewusstem Admin-Klick (Server Action mit doppelter Bestätigung) – nie automatisch.
 * Reine DB-Funktionen mit `db` als Parameter (testbar mit Temp-DB); die Blob-Löschung wird
 * als Funktion übergeben. Admins, Seiten, Einstellungen und Programmpunkte bleiben immer erhalten.
 */
import { count, eq, isNotNull, or, sql } from "drizzle-orm";
import { guests, householdResponses, households, photos, posts, rsvps, sessions, settings } from "@/db/schema";
import type { Database } from "@/lib/stats/queries";

/** Löscht Dateien im Blob-Store anhand ihrer Pfadnamen (Implementierung: `./blobs.ts`). */
export type DeleteBlobs = (pathnames: string[]) => Promise<void>;

export interface PlanningPurgeResult {
  households: number;
  guests: number;
  rsvps: number;
  sessions: number;
}

/**
 * (a) Planungsdaten löschen: Allergien, Essenswünsche und Nachrichten leeren, Zusagen löschen,
 * dann alle Gast-Haushalte samt Personen, Einladungen, Antworten und Gast-Sitzungen.
 * Beiträge/Fotos von Gästen bleiben (Autor/Uploader wird per FK auf null gesetzt) – die
 * haben eine eigene, längere Frist.
 */
export async function purgePlanningData(db: Database): Promise<PlanningPurgeResult> {
  return db.transaction(async (tx) => {
    const [h] = await tx.select({ n: count() }).from(households);
    const [g] = await tx.select({ n: count() }).from(guests);
    const [r] = await tx.select({ n: count() }).from(rsvps);
    const [s] = await tx.select({ n: count() }).from(sessions).where(sql`${sessions.subjectKind} = 'household'`);

    // Erst Inhalte leeren (falls ein Schritt später scheitert, rollt die Transaktion ohnehin zurück).
    await tx.update(guests).set({ allergies: null, diet: "standard" });
    await tx.update(householdResponses).set({ message: null, allergyConsentAt: null });
    await tx.delete(rsvps);
    await tx.delete(sessions).where(sql`${sessions.subjectKind} = 'household'`);
    // Kaskade: guests, household_events, household_responses, (restliche) sessions.
    await tx.delete(households);

    return { households: h?.n ?? 0, guests: g?.n ?? 0, rsvps: r?.n ?? 0, sessions: s?.n ?? 0 };
  });
}

export interface MediaPurgeResult {
  photos: number;
  posts: number;
  blobs: number;
}

/** Alle Blob-Pfade der Fotos (Hauptdatei + Vorschau). */
export async function listPhotoBlobPathnames(db: Database): Promise<string[]> {
  const rows = await db
    .select({ main: photos.blobPathname, thumb: photos.thumbPathname })
    .from(photos)
    .where(or(isNotNull(photos.blobPathname), isNotNull(photos.thumbPathname)));
  return [...new Set(rows.flatMap((r) => [r.main, r.thumb]).filter((p): p is string => Boolean(p)))];
}

/**
 * (b) Fotos & Blog löschen: erst die Blob-Dateien, dann in einer Transaktion alle Beiträge und
 * Foto-Einträge. Reihenfolge bewusst: Scheitert die Blob-Löschung, bleibt die DB unverändert und
 * der Vorgang kann einfach wiederholt werden (bereits gelöschte Dateien sind kein Fehler). Umgekehrt
 * blieben bei einem Fehler unsichtbare Dateien ohne DB-Eintrag zurück.
 */
export async function purgeMediaData(db: Database, deleteBlobs: DeleteBlobs): Promise<MediaPurgeResult> {
  const pathnames = await listPhotoBlobPathnames(db);
  await deleteBlobs(pathnames);
  return db.transaction(async (tx) => {
    const [p] = await tx.select({ n: count() }).from(posts);
    const [f] = await tx.select({ n: count() }).from(photos);
    await tx.delete(posts); // vor photos: posts.cover_photo_id verweist auf photos
    await tx.delete(photos);
    // Paarfoto-Einstellung zeigt sonst auf ein gelöschtes Foto (Zeile bleibt, Wert = „kein Foto“).
    await tx.update(settings).set({ value: "0" }).where(eq(settings.key, "hero_photo_id"));
    return { posts: p?.n ?? 0, photos: f?.n ?? 0, blobs: pathnames.length };
  });
}
