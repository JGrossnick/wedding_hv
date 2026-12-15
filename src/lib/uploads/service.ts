/**
 * Foto hochladen / löschen / moderieren – DB- und speichergebunden, ohne Request
 * (testbar gegen Temp-DB und lokalen Speicher). Aufrufer prüfen Sitzung/Recht über die DAL
 * und reichen den Viewer durch; Besitz wird HIER erneut geprüft (IDOR, SECURITY.md §8.3).
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, eq, gte, inArray, sql } from "drizzle-orm";
import { admins, households, photos, settings as settingsTable, type PhotoStatus } from "@/db/schema";
import type { Settings } from "@/db/settings-keys";
import type { DbOrTx, Viewer } from "@/lib/dal-core";
import type { PhotoStorage } from "@/lib/storage";
import { ImageRejectedError, MAX_UPLOAD_BYTES, detectImageKind, processImage } from "./image";

/** Rate-Limit (SECURITY.md §8): Fotos pro Stunde und Haushalt. Admins großzügiger. */
export const UPLOADS_PER_HOUR = { household: 30, admin: 300 } as const;
export const CAPTION_MAX = 200;
export const ALBUM_MAX = 60;

export const UPLOAD_MESSAGES = {
  disabled: "Das Hochladen von Fotos ist gerade ausgeschaltet.",
  forbidden: "Für deine Einladung ist das Hochladen von Fotos nicht freigeschaltet.",
  empty: "Bitte wähle ein Foto aus.",
  tooLarge: "Dieses Foto ist zu groß. Bitte wähle ein kleineres Bild.",
  type: "Diese Datei ist kein unterstütztes Foto. Erlaubt sind JPEG, PNG, WebP (und HEIC, falls dein Gerät es umwandelt).",
  decode: "Dieses Foto konnte leider nicht gelesen werden. Bitte versuche ein anderes Bild.",
  pixels: "Dieses Foto hat zu viele Pixel. Bitte wähle ein kleineres Bild.",
  storageFull:
    "Der Speicherplatz für Fotos ist leider voll. Bitte sag dem Brautpaar Bescheid – wir kümmern uns darum.",
  rateLimited: "Du hast in der letzten Stunde schon sehr viele Fotos hochgeladen. Bitte mach später weiter.",
  failed: "Das Hochladen hat leider nicht geklappt. Bitte versuche es gleich noch einmal.",
} as const;

export type UploadResult =
  | { ok: true; id: number; status: PhotoStatus }
  | { ok: false; code: keyof typeof UPLOAD_MESSAGES; message: string };

const fail = (code: keyof typeof UPLOAD_MESSAGES): UploadResult => ({ ok: false, code, message: UPLOAD_MESSAGES[code] });

/** Belegter Speicher (Haupt- + Vorschaudatei aller Fotos, auch ausstehender). */
export async function usedPhotoBytes(db: DbOrTx): Promise<number> {
  const row = await db
    .select({ bytes: sql<number>`coalesce(sum(${photos.bytes} + ${photos.thumbBytes}), 0)`.mapWith(Number) })
    .from(photos)
    .get();
  return row?.bytes ?? 0;
}

/** Würde ein Upload dieser Größe das Speicherlimit überschreiten? (Logik-Regel 7) */
export function exceedsStorageLimit(usedBytes: number, incomingBytes: number, limitBytes: number): boolean {
  return usedBytes + incomingBytes > limitBytes;
}

export type UploadInput = {
  viewer: Viewer;
  data: Buffer;
  caption?: string | null;
  album?: string | null;
  settings: Pick<Settings, "photo_uploads_enabled" | "photos_require_approval" | "photo_storage_limit_bytes" | "upload_max_bytes" | "photo_max_dimension">;
  now?: Date;
};

/**
 * Prüft Recht, Limits und Bild, codiert neu, speichert beide Dateien und legt den Datensatz an.
 * Gast-Uploads sind `ausstehend` (sofern Freigabe verlangt), Admin-Uploads sofort `freigegeben`.
 */
export async function uploadPhoto(db: DbOrTx, storage: PhotoStorage, input: UploadInput): Promise<UploadResult> {
  const { viewer, data, settings } = input;
  const now = input.now ?? new Date();
  if (viewer.kind === "guest" && !viewer.canUpload) return fail("forbidden");
  if (!settings.photo_uploads_enabled && viewer.kind === "guest") return fail("disabled");
  if (data.length === 0) return fail("empty");
  if (data.length > Math.min(settings.upload_max_bytes, MAX_UPLOAD_BYTES)) return fail("tooLarge");
  if (!detectImageKind(data)) return fail("type");

  // Rate-Limit pro Haushalt bzw. Admin.
  const since = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const owner =
    viewer.kind === "admin" ? eq(photos.uploaderAdminId, viewer.adminId) : eq(photos.uploaderHouseholdId, viewer.householdId);
  const maxPerHour = UPLOADS_PER_HOUR[viewer.kind === "admin" ? "admin" : "household"];
  const countRecent = async (q: DbOrTx) =>
    (await q.select({ n: count() }).from(photos).where(and(owner, gte(photos.createdAt, since))).get())?.n ?? 0;
  if ((await countRecent(db)) >= maxPerHour) return fail("rateLimited");

  // Speicher-Obergrenze VOR der teuren Verarbeitung grob prüfen (Upload-Größe als Obergrenze) …
  const used = await usedPhotoBytes(db);
  if (used >= settings.photo_storage_limit_bytes) return fail("storageFull");

  let processed;
  try {
    processed = await processImage(data, { maxEdge: Math.min(settings.photo_max_dimension, 2048) });
  } catch (error) {
    if (error instanceof ImageRejectedError) {
      return fail(error.reason === "type" ? "type" : error.reason === "too_large_pixels" ? "pixels" : "decode");
    }
    throw error;
  }
  // … und danach exakt mit den tatsächlichen Dateigrößen.
  const total = processed.full.length + processed.thumb.length;
  if (exceedsStorageLimit(used, total, settings.photo_storage_limit_bytes)) return fail("storageFull");

  const id = randomUUID();
  const blobPathname = `photos/${id}.webp`;
  const thumbPathname = `photos/${id}-thumb.webp`;
  await storage.put(blobPathname, processed.full, "image/webp");
  try {
    await storage.put(thumbPathname, processed.thumb, "image/webp");
    const status: PhotoStatus =
      viewer.kind === "admin" || !settings.photos_require_approval ? "freigegeben" : "ausstehend";
    // Rate-Limit und Speichergrenze direkt vor dem Eintrag ERNEUT prüfen – in einer Schreib-
    // Transaktion, damit parallele Uploads die Grenzen nicht gemeinsam überschreiten
    // (Stresstest: 8 parallele Uploads bei Platz für 2 → vorher alle 8 gespeichert).
    const outcome = await db.transaction(async (tx) => {
      if ((await countRecent(tx)) >= maxPerHour) return "rateLimited" as const;
      if (exceedsStorageLimit(await usedPhotoBytes(tx), total, settings.photo_storage_limit_bytes)) return "storageFull" as const;
      const [row] = await tx
        .insert(photos)
        .values({
          blobPathname,
          thumbPathname,
          width: processed.width,
          height: processed.height,
          bytes: processed.full.length,
          thumbBytes: processed.thumb.length,
          contentType: "image/webp",
          caption: input.caption?.trim().slice(0, CAPTION_MAX) || null,
          album: input.album?.trim().slice(0, ALBUM_MAX) || null,
          uploaderKind: viewer.kind === "admin" ? "admin" : "household",
          uploaderAdminId: viewer.kind === "admin" ? viewer.adminId : null,
          uploaderHouseholdId: viewer.kind === "guest" ? viewer.householdId : null,
          status,
          reviewedAt: viewer.kind === "admin" ? now.toISOString() : null,
          reviewedByAdminId: viewer.kind === "admin" ? viewer.adminId : null,
          createdAt: now.toISOString(),
        })
        .returning({ id: photos.id });
      return row;
    });
    if (typeof outcome === "string") {
      await storage.del([blobPathname, thumbPathname]).catch(() => undefined);
      return fail(outcome);
    }
    return { ok: true, id: outcome.id, status };
  } catch (error) {
    // Keine verwaisten Dateien hinterlassen.
    await storage.del([blobPathname, thumbPathname]).catch(() => undefined);
    throw error;
  }
}

/** Darf der Viewer dieses Foto löschen? Admin: alle; Gast: nur eigene. */
export function canDeletePhoto(viewer: Viewer, photo: { uploaderKind: string; uploaderHouseholdId: number | null }): boolean {
  if (viewer.kind === "admin") return true;
  return photo.uploaderKind === "household" && photo.uploaderHouseholdId === viewer.householdId;
}

/**
 * Löscht Fotos (Datensatz + beide Dateien). Gäste nur eigene – fremde IDs werden ignoriert.
 * Titelbilder von Artikeln werden per FK auf null gesetzt; ein Paarfoto-Verweis wird entfernt.
 * Liefert die Zahl der gelöschten Fotos.
 */
export async function deletePhotos(db: DbOrTx, storage: PhotoStorage, viewer: Viewer, ids: number[]): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await db
    .select({
      id: photos.id,
      uploaderKind: photos.uploaderKind,
      uploaderHouseholdId: photos.uploaderHouseholdId,
      blobPathname: photos.blobPathname,
      thumbPathname: photos.thumbPathname,
    })
    .from(photos)
    .where(inArray(photos.id, ids));
  const allowed = rows.filter((r) => canDeletePhoto(viewer, r));
  if (allowed.length === 0) return 0;
  await db.delete(photos).where(inArray(photos.id, allowed.map((r) => r.id)));
  await db
    .delete(settingsTable)
    .where(and(eq(settingsTable.key, "hero_photo_id"), inArray(settingsTable.value, allowed.map((r) => String(r.id)))));
  // Dateien nach dem DB-Eintrag löschen: schlägt das fehl, bleibt höchstens eine verwaiste Datei.
  const paths = allowed.flatMap((r) => [r.blobPathname, r.thumbPathname].filter((p): p is string => Boolean(p)));
  try {
    await storage.del(paths);
  } catch (error) {
    console.error("photo_blob_delete_failed", { count: paths.length, error: error instanceof Error ? error.name : "unknown" });
  }
  return allowed.length;
}

/** Moderation (nur Admin – Aufrufer prüft `requireAdmin()`). */
export async function reviewPhotos(
  db: DbOrTx,
  adminId: number,
  ids: number[],
  status: Exclude<PhotoStatus, "ausstehend"> | "ausstehend",
  now: Date = new Date(),
): Promise<number> {
  if (ids.length === 0) return 0;
  const result = await db
    .update(photos)
    .set({ status, reviewedAt: now.toISOString(), reviewedByAdminId: adminId })
    .where(inArray(photos.id, ids))
    .returning({ id: photos.id });
  return result.length;
}

export type OwnPhoto = { id: number; caption: string | null; status: PhotoStatus; createdAt: string };

/** Eigene Uploads eines Haushalts (inkl. ausstehender/abgelehnter) – nur für den Haushalt selbst. */
export async function listOwnPhotos(db: DbOrTx, householdId: number): Promise<OwnPhoto[]> {
  return db
    .select({ id: photos.id, caption: photos.caption, status: photos.status, createdAt: photos.createdAt })
    .from(photos)
    .where(and(eq(photos.uploaderKind, "household"), eq(photos.uploaderHouseholdId, householdId)))
    .orderBy(sql`${photos.createdAt} desc`, sql`${photos.id} desc`)
    .limit(200);
}

export async function updatePhotoMeta(db: DbOrTx, id: number, caption: string | null, album: string | null): Promise<boolean> {
  const res = await db
    .update(photos)
    .set({ caption: caption?.trim().slice(0, CAPTION_MAX) || null, album: album?.trim().slice(0, ALBUM_MAX) || null })
    .where(eq(photos.id, id))
    .returning({ id: photos.id });
  return res.length === 1;
}

export type AdminPhoto = {
  id: number;
  caption: string | null;
  album: string | null;
  status: PhotoStatus;
  createdAt: string;
  bytes: number;
  uploader: string;
};

export async function listPhotosForAdmin(db: DbOrTx, status?: PhotoStatus): Promise<AdminPhoto[]> {
  const rows = await db
    .select({
      id: photos.id,
      caption: photos.caption,
      album: photos.album,
      status: photos.status,
      createdAt: photos.createdAt,
      bytes: sql<number>`${photos.bytes} + ${photos.thumbBytes}`.mapWith(Number),
      uploaderKind: photos.uploaderKind,
      householdName: households.displayName,
      adminName: admins.name,
    })
    .from(photos)
    .leftJoin(households, eq(households.id, photos.uploaderHouseholdId))
    .leftJoin(admins, eq(admins.id, photos.uploaderAdminId))
    .where(status ? eq(photos.status, status) : undefined)
    .orderBy(sql`${photos.createdAt} desc`, sql`${photos.id} desc`)
    .limit(500);
  return rows.map(({ uploaderKind, householdName, adminName, ...r }) => ({
    ...r,
    uploader: uploaderKind === "admin" ? `${adminName ?? "Admin"} (Admin)` : (householdName ?? "Gast (gelöscht)"),
  }));
}

export async function countPhotosByStatus(db: DbOrTx): Promise<Record<PhotoStatus, number>> {
  const rows = await db.select({ status: photos.status, n: count() }).from(photos).groupBy(photos.status);
  const out = { ausstehend: 0, freigegeben: 0, abgelehnt: 0 } as Record<PhotoStatus, number>;
  for (const r of rows) out[r.status] = r.n;
  return out;
}

/** Ist das Foto freigegeben? (Voraussetzung für Paarfoto/Titelbild) */
export async function isApprovedPhoto(db: DbOrTx, id: number): Promise<boolean> {
  const row = await db.select({ id: photos.id }).from(photos).where(and(eq(photos.id, id), eq(photos.status, "freigegeben"))).get();
  return Boolean(row);
}
