"use server";
/**
 * Foto-Upload (ein Bild pro Aufruf, vom Browser vorab verkleinert) und Löschen eigener Fotos.
 * Recht `upload` über die DAL; Besitz, Limits, Magic Bytes, Neucodierung in src/lib/uploads.
 */
import { updateTag } from "next/cache";
import { db } from "@/db/client";
import { parseId } from "@/lib/admin/ids";
import { CONTENT_TAGS, loadSettingsFresh } from "@/lib/content";
import { PermissionError, audit, renewCurrentSession, requirePermission, requireViewer } from "@/lib/dal";
import { FORBIDDEN_ERROR, GENERIC_ERROR, fail, ok, text, type FormState } from "@/lib/form-state";
import { photoStorage } from "@/lib/storage";
import { ALBUM_MAX, CAPTION_MAX, UPLOAD_MESSAGES, deletePhotos, uploadPhoto } from "@/lib/uploads/service";

export type UploadActionResult = { ok: boolean; message: string; pending?: boolean };

export async function uploadPhotoAction(formData: FormData): Promise<UploadActionResult> {
  let viewer;
  try {
    viewer = await requirePermission("upload");
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, message: UPLOAD_MESSAGES.forbidden };
    throw error;
  }
  await renewCurrentSession();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: UPLOAD_MESSAGES.empty };
  const settings = await loadSettingsFresh();
  try {
    const result = await uploadPhoto(db, photoStorage(), {
      viewer,
      data: Buffer.from(await file.arrayBuffer()),
      caption: text(formData, "caption").slice(0, CAPTION_MAX),
      album: text(formData, "album").slice(0, ALBUM_MAX),
      settings,
    });
    if (!result.ok) {
      console.warn("photo_upload_rejected", { reason: result.code });
      return { ok: false, message: result.message };
    }
    await audit(viewer, "photo.upload", "photo", result.id);
    return {
      ok: true,
      pending: result.status === "ausstehend",
      message: result.status === "ausstehend" ? "Hochgeladen – wartet auf Freigabe." : "Hochgeladen.",
    };
  } catch (error) {
    console.error("photo_upload_failed", { error: error instanceof Error ? error.name : "unknown" });
    return { ok: false, message: UPLOAD_MESSAGES.failed };
  }
}

/** Eigenes Foto löschen (Gast: nur eigene; Admin: alle) – inkl. Datei im Speicher. */
export async function deleteOwnPhotoAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  await renewCurrentSession();
  const id = parseId(text(formData, "id"));
  if (!id) return fail(GENERIC_ERROR);
  const deleted = await deletePhotos(db, photoStorage(), viewer, [id]);
  if (deleted === 0) return fail(FORBIDDEN_ERROR);
  await audit(viewer, "photo.delete", "photo", id);
  // Titelbild-/Paarfoto-Verweise wurden entfernt → gecachte Inhalte erneuern.
  updateTag(CONTENT_TAGS.posts);
  updateTag(CONTENT_TAGS.settings);
  return ok("Das Foto wurde gelöscht.");
}
