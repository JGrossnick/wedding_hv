"use server";
/** Admin: Programmpunkte anlegen, bearbeiten, sortieren, löschen. */
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db/client";
import { createEvent, deleteEvent, moveEvent, updateEvent, type EventInput } from "@/lib/admin/events";
import { parseId } from "@/lib/admin/ids";
import { CONTENT_TAGS } from "@/lib/content";
import { zonedLocalToDate } from "@/lib/datetime";
import { audit, renewCurrentSession, requireAdmin } from "@/lib/dal";
import { GENERIC_ERROR, VALIDATION_ERROR, checkbox, fail, ok, text, zodFieldErrors, type FormState } from "@/lib/form-state";

const localDateTime = (message: string) =>
  z.string().transform((v, ctx) => {
    const d = zonedLocalToDate(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return d.toISOString();
  });

const eventSchema = z
  .object({
    title: z.string().trim().min(1, "Bitte gib einen Titel ein.").max(120, "Höchstens 120 Zeichen."),
    startsAt: localDateTime("Bitte Datum und Uhrzeit angeben."),
    endsAt: z.union([z.literal(""), localDateTime("Bitte ein gültiges Ende angeben.")]),
    locationName: z.string().trim().max(120, "Höchstens 120 Zeichen."),
    address: z.string().trim().max(200, "Höchstens 200 Zeichen."),
    description: z.string().trim().max(4000, "Höchstens 4000 Zeichen."),
  })
  .refine((v) => !v.endsAt || v.endsAt >= v.startsAt, { path: ["endsAt"], message: "Das Ende liegt vor dem Beginn." });

function readEvent(formData: FormData): { ok: true; data: EventInput } | { ok: false; state: FormState } {
  const parsed = eventSchema.safeParse({
    title: text(formData, "title"),
    startsAt: text(formData, "startsAt"),
    endsAt: text(formData, "endsAt").trim(),
    locationName: text(formData, "locationName"),
    address: text(formData, "address"),
    description: text(formData, "description"),
  });
  if (!parsed.success) return { ok: false, state: fail(VALIDATION_ERROR, zodFieldErrors(parsed.error)) };
  const d = parsed.data;
  return {
    ok: true,
    data: {
      title: d.title,
      startsAt: d.startsAt,
      endsAt: d.endsAt || null,
      locationName: d.locationName || null,
      address: d.address || null,
      description: d.description || null,
      rsvpEnabled: checkbox(formData, "rsvpEnabled"),
    },
  };
}

function changed() {
  updateTag(CONTENT_TAGS.events);
  refresh();
}

export async function createEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const input = readEvent(formData);
  if (!input.ok) return input.state;
  const id = await createEvent(db, input.data);
  await audit(admin, "event.create", "event", id);
  changed();
  return ok(`„${input.data.title}“ wurde angelegt. Lade die Haushalte unter „Gäste“ dazu ein.`);
}

export async function updateEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const id = parseId(text(formData, "id"));
  if (!id) return fail(GENERIC_ERROR);
  const input = readEvent(formData);
  if (!input.ok) return input.state;
  if (!(await updateEvent(db, id, input.data))) return fail("Diesen Programmpunkt gibt es nicht mehr.");
  await audit(admin, "event.update", "event", id);
  changed();
  return ok("Gespeichert.");
}

export async function deleteEventAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = parseId(text(formData, "id"));
  if (!id) return fail(GENERIC_ERROR);
  if (!(await deleteEvent(db, id))) return fail("Diesen Programmpunkt gibt es nicht mehr.");
  await audit(admin, "event.delete", "event", id);
  changed();
  return ok("Der Programmpunkt wurde gelöscht.");
}

/** Reihenfolge ändern (einfaches Formular ohne Rückgabe). */
export async function moveEventAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = parseId(text(formData, "id"));
  const direction = z.enum(["up", "down"]).safeParse(text(formData, "direction"));
  if (!id || !direction.success) return;
  await moveEvent(db, id, direction.data);
  changed();
}
