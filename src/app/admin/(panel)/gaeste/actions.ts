"use server";
/**
 * Admin: Haushalte, Personen, Einladungen und stellvertretende Zusage.
 * Jede Action: `requireAdmin()` zuerst, zod, Audit (nur IDs), schmale Rückgabe.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DIET_OPTIONS } from "@/db/schema";
import { db } from "@/db/client";
import {
  addGuest,
  createHousehold,
  deleteGuest,
  deleteHousehold,
  updateGuest,
  updateHousehold,
  type HouseholdInput,
} from "@/lib/admin/households";
import { audit, renewCurrentSession, requireAdmin } from "@/lib/dal";
import {
  CONFLICT_ERROR,
  GENERIC_ERROR,
  VALIDATION_ERROR,
  checkbox,
  conflict,
  fail,
  ok,
  text,
  zodFieldErrors,
  type FormState,
} from "@/lib/form-state";
import { parseRsvpForm } from "@/lib/rsvp/form";
import { loadRsvpView, saveRsvp, summarizeRsvp } from "@/lib/rsvp/store";
import type { RsvpActionState } from "@/lib/rsvp/types";

const id = z.coerce.number().int().positive().max(1_000_000_000);

const householdSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Bitte gib einen Namen für die Einladung ein.")
    .max(120, "Der Name darf höchstens 120 Zeichen haben."),
  notes: z.string().trim().max(1000, "Die Notiz darf höchstens 1000 Zeichen haben."),
  maxCompanions: z.coerce
    .number({ message: "Bitte eine Zahl angeben." })
    .int("Bitte eine ganze Zahl angeben.")
    .min(0, "Mindestens 0.")
    .max(20, "Höchstens 20."),
  eventIds: z.array(id).max(100),
});

function readHousehold(formData: FormData): { ok: true; data: HouseholdInput } | { ok: false; state: FormState } {
  const parsed = householdSchema.safeParse({
    displayName: text(formData, "displayName"),
    notes: text(formData, "notes"),
    maxCompanions: text(formData, "maxCompanions") || "0",
    eventIds: formData.getAll("events").filter((v) => typeof v === "string"),
  });
  if (!parsed.success) return { ok: false, state: fail(VALIDATION_ERROR, zodFieldErrors(parsed.error)) };
  return {
    ok: true,
    data: {
      displayName: parsed.data.displayName,
      notes: parsed.data.notes || null,
      maxCompanions: parsed.data.maxCompanions,
      eventIds: parsed.data.eventIds,
      canPost: checkbox(formData, "canPost"),
      canUpload: checkbox(formData, "canUpload"),
      childrenAllowed: checkbox(formData, "childrenAllowed"),
    },
  };
}

export async function createHouseholdAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const input = readHousehold(formData);
  if (!input.ok) return input.state;
  let householdId: number;
  try {
    ({ id: householdId } = await createHousehold(db, input.data));
  } catch (error) {
    console.error("household_create_failed", { error: error instanceof Error ? error.name : "unknown" });
    return fail(GENERIC_ERROR);
  }
  await audit(admin, "household.create", "household", householdId);
  redirect(`/admin/gaeste/${householdId}?neu=1`);
}

export async function updateHouseholdAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const ids = z.object({ id, version: z.coerce.number().int().min(1) }).safeParse({
    id: text(formData, "id"),
    version: text(formData, "version"),
  });
  if (!ids.success) return fail(GENERIC_ERROR);
  const input = readHousehold(formData);
  if (!input.ok) return input.state;
  const result = await updateHousehold(db, ids.data.id, ids.data.version, input.data);
  if (!result.ok) {
    refresh();
    return result.reason === "conflict" ? conflict(CONFLICT_ERROR) : fail("Diese Einladung gibt es nicht mehr.");
  }
  await audit(admin, "household.update", "household", ids.data.id);
  refresh();
  return ok("Gespeichert.");
}

export async function deleteHouseholdAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = id.safeParse(text(formData, "id"));
  if (!parsed.success) return fail(GENERIC_ERROR);
  const deleted = await deleteHousehold(db, parsed.data);
  if (!deleted) return fail("Diese Einladung gibt es nicht mehr.");
  await audit(admin, "household.delete", "household", parsed.data);
  redirect("/admin/gaeste?geloescht=1");
}

// ---------------------------------------------------------------------------
// Personen
// ---------------------------------------------------------------------------
const guestSchema = z.object({
  householdId: id,
  firstName: z.string().trim().min(1, "Bitte gib einen Vornamen ein.").max(60, "Höchstens 60 Zeichen."),
  lastName: z.string().trim().max(60, "Höchstens 60 Zeichen."),
  diet: z.enum(DIET_OPTIONS, { message: "Bitte wähle eine Option." }),
});

function readGuest(formData: FormData) {
  const parsed = guestSchema.safeParse({
    householdId: text(formData, "householdId"),
    firstName: text(formData, "firstName"),
    lastName: text(formData, "lastName"),
    diet: text(formData, "diet") || "standard",
  });
  if (!parsed.success) return { ok: false as const, state: fail(VALIDATION_ERROR, zodFieldErrors(parsed.error)) };
  const { householdId, ...rest } = parsed.data;
  return {
    ok: true as const,
    householdId,
    data: { ...rest, isChild: checkbox(formData, "isChild"), isCompanion: checkbox(formData, "isCompanion") },
  };
}

export async function addGuestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const input = readGuest(formData);
  if (!input.ok) return input.state;
  const guestId = await addGuest(db, input.householdId, input.data);
  if (guestId === null) return fail("Diese Einladung gibt es nicht mehr.");
  await audit(admin, "guest.create", "guest", guestId);
  refresh();
  return ok(`${input.data.firstName} wurde hinzugefügt.`);
}

export async function updateGuestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const guestId = id.safeParse(text(formData, "guestId"));
  const input = readGuest(formData);
  if (!input.ok) return input.state;
  if (!guestId.success) return fail(GENERIC_ERROR);
  const updated = await updateGuest(db, input.householdId, guestId.data, input.data);
  if (!updated) return fail("Diese Person gibt es nicht mehr.");
  await audit(admin, "guest.update", "guest", guestId.data);
  refresh();
  return ok("Gespeichert.");
}

export async function deleteGuestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = z.object({ householdId: id, guestId: id }).safeParse({
    householdId: text(formData, "householdId"),
    guestId: text(formData, "guestId"),
  });
  if (!parsed.success) return fail(GENERIC_ERROR);
  const deleted = await deleteGuest(db, parsed.data.householdId, parsed.data.guestId);
  if (!deleted) return fail("Diese Person gibt es nicht mehr.");
  await audit(admin, "guest.delete", "guest", parsed.data.guestId);
  refresh();
  return ok("Die Person wurde entfernt.");
}

// ---------------------------------------------------------------------------
// Zusage stellvertretend bearbeiten (gleiche Regeln wie für Gäste, aber ohne Frist)
// ---------------------------------------------------------------------------
/** Frist-Ersatz für Admins: Regel 3 gilt nur für Gäste. */
const NO_DEADLINE = new Date("9999-12-31T23:59:59.000Z");

export async function adminSaveRsvp(householdId: number, _prev: RsvpActionState, formData: FormData): Promise<RsvpActionState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const nonce = Date.now();
  const hid = id.safeParse(householdId);
  if (!hid.success) return { status: "error", message: GENERIC_ERROR, nonce };

  const parsed = parseRsvpForm(formData);
  if (!parsed.ok) return { status: "error", message: parsed.message, fieldErrors: parsed.fieldErrors, nonce };
  let result;
  try {
    result = await saveRsvp(db, {
      householdId: hid.data,
      sessionId: admin.sessionId,
      deadline: NO_DEADLINE,
      submission: parsed.data,
    });
  } catch (error) {
    console.error("rsvp_admin_save_failed", { household: hid.data, error: error instanceof Error ? error.name : "unknown" });
    return { status: "error", message: GENERIC_ERROR, nonce };
  }
  if (!result.ok) {
    if (result.code === "conflict") {
      refresh();
      return { status: "conflict", message: result.message, nonce };
    }
    return { status: "error", message: result.message, fieldErrors: result.fieldErrors, nonce };
  }
  await audit(admin, "rsvp.admin_update", "household", hid.data);
  refresh();
  const view = await loadRsvpView(db, hid.data);
  return {
    status: "success",
    message: "Die Antwort wurde stellvertretend gespeichert.",
    summary: view
      ? summarizeRsvp(view).map((s) => ({
          ...s,
          answers: s.answers.filter((a) => a.answer !== "offen") as { event: string; answer: "zugesagt" | "abgesagt" }[],
        }))
      : [],
    nonce,
  };
}
