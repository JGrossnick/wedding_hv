"use server";
/** Admin: Codes neu erzeugen, alle Gäste abmelden. */
import { refresh } from "next/cache";
import { db } from "@/db/client";
import { logoutAllGuests, regenerateCode } from "@/lib/admin/households";
import { parseId } from "@/lib/admin/ids";
import { audit, requireAdmin } from "@/lib/dal";
import { GENERIC_ERROR, fail, ok, text, type FormState } from "@/lib/form-state";

export async function regenerateCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = parseId(text(formData, "id"));
  if (!id) return fail(GENERIC_ERROR);
  const code = await regenerateCode(db, id);
  if (!code) return fail("Diese Einladung gibt es nicht mehr.");
  await audit(admin, "code.regenerate", "household", id);
  refresh();
  return ok("Neuer Code erzeugt. Alle Geräte dieses Haushalts wurden abgemeldet – bitte drucke die Einladung neu.");
}

export async function logoutAllGuestsAction(): Promise<FormState> {
  const admin = await requireAdmin();
  const count = await logoutAllGuests(db);
  await audit(admin, "sessions.logout_all_guests", "session", undefined);
  return ok(count === 1 ? "1 Gast-Anmeldung wurde beendet." : `${count} Gast-Anmeldungen wurden beendet.`);
}
