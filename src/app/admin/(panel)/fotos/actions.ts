"use server";
/** Admin: Fotos moderieren, beschriften, löschen, Paarfoto festlegen. */
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db/client";
import { parseId } from "@/lib/admin/ids";
import { setSetting } from "@/lib/admin/settings";
import { CONTENT_TAGS } from "@/lib/content";
import { audit, requireAdmin } from "@/lib/dal";
import { GENERIC_ERROR, VALIDATION_ERROR, fail, ok, text, zodFieldErrors, type FormState } from "@/lib/form-state";
import { photoStorage } from "@/lib/storage";
import { ALBUM_MAX, CAPTION_MAX, deletePhotos, isApprovedPhoto, reviewPhotos, updatePhotoMeta } from "@/lib/uploads/service";
import { photos } from "@/db/schema";
import { eq } from "drizzle-orm";

/** Freigeben/Ablehnen (einzeln oder „alle ausstehenden“). */
export async function reviewPhotoAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const status = z.enum(["freigegeben", "abgelehnt", "ausstehend"]).safeParse(text(formData, "status"));
  if (!status.success) return;
  let ids: number[];
  if (text(formData, "all") === "pending") {
    ids = (await db.select({ id: photos.id }).from(photos).where(eq(photos.status, "ausstehend"))).map((r) => r.id);
  } else {
    const id = parseId(text(formData, "id"));
    ids = id ? [id] : [];
  }
  const n = await reviewPhotos(db, admin.adminId, ids, status.data);
  for (const id of ids.slice(0, n)) await audit(admin, `photo.${status.data === "freigegeben" ? "approve" : status.data === "abgelehnt" ? "reject" : "reset"}`, "photo", id);
  // Titelbilder/Paarfoto zeigen nur freigegebene Fotos.
  updateTag(CONTENT_TAGS.posts);
  refresh();
}

const metaSchema = z.object({
  caption: z.string().trim().max(CAPTION_MAX, `Höchstens ${CAPTION_MAX} Zeichen.`),
  album: z.string().trim().max(ALBUM_MAX, `Höchstens ${ALBUM_MAX} Zeichen.`),
});

export async function updatePhotoMetaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = parseId(text(formData, "id"));
  if (!id) return fail(GENERIC_ERROR);
  const parsed = metaSchema.safeParse({ caption: text(formData, "caption"), album: text(formData, "album") });
  if (!parsed.success) return fail(VALIDATION_ERROR, zodFieldErrors(parsed.error));
  if (!(await updatePhotoMeta(db, id, parsed.data.caption, parsed.data.album))) return fail("Dieses Foto gibt es nicht mehr.");
  await audit(admin, "photo.update", "photo", id);
  refresh();
  return ok("Gespeichert.");
}

export async function deletePhotoAdminAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = parseId(text(formData, "id"));
  if (!id) return fail(GENERIC_ERROR);
  const n = await deletePhotos(db, photoStorage(), admin, [id]);
  if (n === 0) return fail("Dieses Foto gibt es nicht mehr.");
  await audit(admin, "photo.delete", "photo", id);
  updateTag(CONTENT_TAGS.posts);
  updateTag(CONTENT_TAGS.settings);
  return ok("Das Foto wurde gelöscht.");
}

/** Paarfoto im Torbogen der Startseite festlegen (0 = entfernen). Nur freigegebene Fotos. */
export async function setHeroPhotoAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const raw = text(formData, "id");
  const id = raw === "0" ? 0 : parseId(raw);
  if (id === null) return;
  if (id !== 0 && !(await isApprovedPhoto(db, id))) return;
  await setSetting(db, "hero_photo_id", String(id));
  await audit(admin, "settings.hero_photo", "photo", id);
  updateTag(CONTENT_TAGS.settings);
  refresh();
}
