"use server";
/**
 * Löschfristen ausführen (PLAN §8, DATENSCHUTZ-ENTWURF D2). Nur Admins, doppelte Bestätigung:
 * Häkchen „Sicherung heruntergeladen“ UND Eingabe des Wortes „LÖSCHEN“ – beides serverseitig geprüft.
 * Gelöscht wird nie automatisch, nur über diese Actions.
 */
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db/client";
import { CONTENT_TAGS } from "@/lib/content";
import { audit, renewCurrentSession, requireAdmin } from "@/lib/dal";
import { checkbox, fail, GENERIC_ERROR, ok, text, zodFieldErrors, type FormState } from "@/lib/form-state";
import { deleteBlobs } from "@/lib/retention/blobs";
import { purgeMediaData, purgePlanningData } from "@/lib/retention/purge";

const CONFIRM_WORD = "LÖSCHEN";

const confirmSchema = z.object({
  backup: z.literal(true, { message: "Bitte bestätige, dass du vorher eine Sicherung heruntergeladen hast." }),
  confirm: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v.toLocaleUpperCase("de-DE") === CONFIRM_WORD, { message: `Bitte tippe genau „${CONFIRM_WORD}“ ein.` }),
});

function parseConfirmation(formData: FormData) {
  return confirmSchema.safeParse({ backup: checkbox(formData, "backup"), confirm: text(formData, "confirm") });
}

export async function purgePlanningAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const parsed = parseConfirmation(formData);
  if (!parsed.success) return fail("Bitte bestätige das Löschen.", zodFieldErrors(parsed.error));
  try {
    const result = await purgePlanningData(db);
    await audit(admin, "retention.purge_planning", "retention", "planning");
    refresh();
    return ok(
      `Erledigt: ${result.households} Haushalte mit ${result.guests} Personen, ${result.rsvps} Zusagen und ${result.sessions} Gast-Anmeldungen wurden gelöscht.`,
    );
  } catch (error) {
    console.error("purge_planning_failed", { error: error instanceof Error ? error.name : "unknown" });
    return fail(GENERIC_ERROR);
  }
}

export async function purgeMediaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const parsed = parseConfirmation(formData);
  if (!parsed.success) return fail("Bitte bestätige das Löschen.", zodFieldErrors(parsed.error));
  try {
    const result = await purgeMediaData(db, deleteBlobs);
    await audit(admin, "retention.purge_media", "retention", "media");
    updateTag(CONTENT_TAGS.posts);
    updateTag(CONTENT_TAGS.settings);
    refresh();
    return ok(`Erledigt: ${result.photos} Fotos (${result.blobs} Dateien) und ${result.posts} Blogartikel wurden gelöscht.`);
  } catch (error) {
    console.error("purge_media_failed", { error: error instanceof Error ? error.name : "unknown" });
    return fail("Das Löschen hat nicht vollständig geklappt. Es wurde nichts aus der Datenbank entfernt – bitte versuche es noch einmal.");
  }
}
