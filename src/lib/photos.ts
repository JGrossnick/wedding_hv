/**
 * Auslieferung geschützter Fotos aus dem PRIVATEN Blob-Store bzw. lokal aus `.data/blob`
 * (src/lib/storage, SECURITY.md §9).
 * Blob-Pfade/URLs verlassen den Server nie.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { photos } from "@/db/schema";
import { getSession, type Viewer } from "@/lib/dal";
import { photoStorage } from "@/lib/storage";

const idSchema = z.coerce.number().int().positive().max(1_000_000_000);
const ALLOWED_TYPES = new Set(["image/webp", "image/jpeg"]);

function canSee(viewer: Viewer, photo: { status: string; uploaderHouseholdId: number | null }): boolean {
  if (viewer.kind === "admin") return true;
  if (photo.status === "freigegeben") return true;
  return photo.uploaderHouseholdId !== null && photo.uploaderHouseholdId === viewer.householdId;
}

const json = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function servePhoto(rawId: string, variant: "full" | "thumb"): Promise<Response> {
  const viewer = await getSession();
  if (!viewer) return json(401, "unauthorized");
  const id = idSchema.safeParse(rawId);
  if (!id.success) return json(404, "not_found");

  const photo = await db
    .select({
      status: photos.status,
      uploaderHouseholdId: photos.uploaderHouseholdId,
      blobPathname: photos.blobPathname,
      thumbPathname: photos.thumbPathname,
      contentType: photos.contentType,
    })
    .from(photos)
    .where(eq(photos.id, id.data))
    .get();
  // Nicht sichtbar → 404 (nicht 403), damit die Existenz nicht verraten wird.
  if (!photo || !canSee(viewer, photo)) return json(404, "not_found");

  const pathname = variant === "thumb" ? (photo.thumbPathname ?? photo.blobPathname) : photo.blobPathname;
  const contentType = variant === "thumb" && photo.thumbPathname ? "image/webp" : photo.contentType;
  if (!ALLOWED_TYPES.has(contentType)) return json(404, "not_found");

  let blob;
  try {
    blob = await photoStorage().get(pathname);
  } catch (error) {
    console.error("photo_fetch_failed", { photo: id.data, error: error instanceof Error ? error.name : "unknown" });
    return json(502, "unavailable");
  }
  if (!blob) return json(404, "not_found");

  return new Response(blob.stream, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
