"use server";
/** Admin: Seiteninhalte (Home, Location, Datenschutz, Impressum) speichern. */
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { PAGE_SLUGS } from "@/db/schema";
import { db } from "@/db/client";
import { savePage } from "@/lib/admin/settings";
import { CONTENT_TAGS } from "@/lib/content";
import { audit, renewCurrentSession, requireAdmin } from "@/lib/dal";
import { GENERIC_ERROR, VALIDATION_ERROR, fail, ok, text, zodFieldErrors, type FormState } from "@/lib/form-state";

const pageSchema = z.object({
  slug: z.enum(PAGE_SLUGS),
  title: z.string().trim().min(1, "Bitte gib eine Überschrift ein.").max(120, "Höchstens 120 Zeichen."),
  bodyMd: z.string().max(50_000, "Der Text ist zu lang."),
});

export async function savePageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const parsed = pageSchema.safeParse({
    slug: text(formData, "slug"),
    title: text(formData, "title"),
    bodyMd: text(formData, "bodyMd").replace(/\r\n/g, "\n"),
  });
  if (!parsed.success) {
    const errors = zodFieldErrors(parsed.error);
    return errors.slug ? fail(GENERIC_ERROR) : fail(VALIDATION_ERROR, errors);
  }
  await savePage(db, parsed.data.slug, parsed.data.title, parsed.data.bodyMd);
  await audit(admin, "page.update", "page", parsed.data.slug);
  updateTag(CONTENT_TAGS.pages);
  refresh();
  return ok("Gespeichert. Die Seite ist sofort aktualisiert.");
}
