"use server";
/**
 * Blogartikel speichern/löschen – für Admins (alle Artikel) und Gäste mit `can_post`
 * (nur eigene, Logik-Regel 5). Rechte: DAL (`requirePermission`) + `canEditPost` in lib.
 */
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { POST_STATUSES } from "@/db/schema";
import { db } from "@/db/client";
import { parseId } from "@/lib/admin/ids";
import { BODY_MAX, EXCERPT_MAX, SLUG_MAX, TITLE_MAX, createPost, deletePost, updatePost } from "@/lib/admin/posts";
import { CONTENT_TAGS } from "@/lib/content";
import { PermissionError, audit, renewCurrentSession, requirePermission } from "@/lib/dal";
import {
  FORBIDDEN_ERROR,
  GENERIC_ERROR,
  VALIDATION_ERROR,
  fail,
  ok,
  text,
  zodFieldErrors,
  type FormState,
} from "@/lib/form-state";

const postSchema = z.object({
  title: z.string().trim().min(1, "Bitte gib einen Titel ein.").max(TITLE_MAX, `Höchstens ${TITLE_MAX} Zeichen.`),
  slug: z
    .string()
    .trim()
    .max(SLUG_MAX, `Höchstens ${SLUG_MAX} Zeichen.`)
    .regex(/^[a-zA-Z0-9äöüÄÖÜß -]*$/, "Nur Buchstaben, Ziffern und Bindestriche."),
  excerpt: z.string().trim().max(EXCERPT_MAX, `Höchstens ${EXCERPT_MAX} Zeichen.`),
  bodyMd: z.string().max(BODY_MAX, "Der Text ist zu lang."),
  coverPhotoId: z.union([z.literal(""), z.coerce.number().int().positive()]),
  status: z.enum(POST_STATUSES, { message: "Bitte wähle Entwurf oder Veröffentlichen." }),
});

async function viewerWithPostRight() {
  try {
    return await requirePermission("post");
  } catch (error) {
    if (error instanceof PermissionError) return null;
    throw error;
  }
}

export async function savePostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await viewerWithPostRight();
  if (!viewer) return fail(FORBIDDEN_ERROR);
  await renewCurrentSession();
  const parsed = postSchema.safeParse({
    title: text(formData, "title"),
    slug: text(formData, "slug"),
    excerpt: text(formData, "excerpt"),
    bodyMd: text(formData, "bodyMd").replace(/\r\n/g, "\n"),
    coverPhotoId: text(formData, "coverPhotoId"),
    status: text(formData, "status"),
  });
  if (!parsed.success) return fail(VALIDATION_ERROR, zodFieldErrors(parsed.error));
  const input = {
    title: parsed.data.title,
    slug: parsed.data.slug || undefined,
    excerpt: parsed.data.excerpt || null,
    bodyMd: parsed.data.bodyMd,
    coverPhotoId: parsed.data.coverPhotoId === "" ? null : parsed.data.coverPhotoId,
    status: parsed.data.status,
  };

  const rawId = text(formData, "id");
  const id = rawId ? parseId(rawId) : null;
  if (rawId && !id) return fail(GENERIC_ERROR);
  const result = id ? await updatePost(db, viewer, id, input) : await createPost(db, viewer, input);
  if (!result.ok) {
    if (result.reason === "cover") return fail(VALIDATION_ERROR, { coverPhotoId: "Dieses Foto ist nicht (mehr) freigegeben." });
    if (result.reason === "missing") return fail("Diesen Beitrag gibt es nicht mehr.");
    return fail(FORBIDDEN_ERROR);
  }
  await audit(viewer, id ? "post.update" : "post.create", "post", result.id);
  updateTag(CONTENT_TAGS.posts);

  const editUrl = viewer.kind === "admin" ? `/admin/blog/${result.id}` : `/blog/${result.slug}/bearbeiten`;
  const previousSlug = text(formData, "currentSlug");
  if (!id || (viewer.kind === "guest" && previousSlug !== result.slug)) redirect(`${editUrl}?gespeichert=1`);
  refresh();
  return ok(input.status === "veröffentlicht" ? "Gespeichert und veröffentlicht." : "Als Entwurf gespeichert.");
}

export async function deletePostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await viewerWithPostRight();
  if (!viewer) return fail(FORBIDDEN_ERROR);
  await renewCurrentSession();
  const id = parseId(text(formData, "id"));
  if (!id) return fail(GENERIC_ERROR);
  const result = await deletePost(db, viewer, id);
  if (!result.ok) return fail(result.reason === "missing" ? "Diesen Beitrag gibt es nicht mehr." : FORBIDDEN_ERROR);
  await audit(viewer, "post.delete", "post", id);
  updateTag(CONTENT_TAGS.posts);
  redirect(viewer.kind === "admin" ? "/admin/blog?geloescht=1" : "/blog?geloescht=1");
}
