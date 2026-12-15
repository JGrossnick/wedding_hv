/**
 * FormData → strukturierte Zusage (zod, deutsche Fehlermeldungen pro Feld).
 *
 * Prüft nur Form und Format. Fachregeln (eigener Haushalt, eingeladene Programmpunkte,
 * Frist, Maximalzahlen, Version, Einwilligung) prüft `rules.ts` gegen den DB-Stand.
 * Unbekannte Felder werden ignoriert.
 */
import { z } from "zod";
import { DIET_OPTIONS } from "@/db/schema";
import {
  ALLERGIES_MAX,
  MESSAGE_MAX,
  NAME_MAX,
  NEW_GUEST_KINDS,
  RSVP_ANSWERS,
  fieldName,
  type ExistingGuestInput,
  type FieldErrors,
  type NewGuestInput,
  type RsvpAnswer,
  type RsvpSubmission,
} from "./types";

const MAX_FIELDS = 600;
const MAX_NEW_GUESTS = 30;

const versionSchema = z.coerce.number().int().min(0).max(1_000_000);
const idSchema = z.coerce.number().int().positive().max(1_000_000_000);
const firstNameSchema = z
  .string()
  .trim()
  .min(1, "Bitte gib einen Vornamen ein.")
  .max(NAME_MAX, `Bitte höchstens ${NAME_MAX} Zeichen.`);
const lastNameSchema = z.string().trim().max(NAME_MAX, `Bitte höchstens ${NAME_MAX} Zeichen.`);
const dietSchema = z.enum(DIET_OPTIONS, { error: "Bitte wähle einen Essenswunsch aus der Liste." });
const allergiesSchema = z
  .string()
  .trim()
  .max(ALLERGIES_MAX, `Bitte fasse dich kürzer (höchstens ${ALLERGIES_MAX} Zeichen).`);
const answerSchema = z.enum(RSVP_ANSWERS, { error: "Bitte wähle „Ich komme“ oder „Ich komme nicht“." });
const kindSchema = z.enum(NEW_GUEST_KINDS);
const messageSchema = z
  .string()
  .trim()
  .max(MESSAGE_MAX, `Deine Nachricht ist zu lang (höchstens ${MESSAGE_MAX} Zeichen).`);
const keySchema = z.string().regex(/^[a-z0-9]{1,12}$/);

export type ParseResult =
  | { ok: true; data: RsvpSubmission }
  | { ok: false; fieldErrors: FieldErrors; message: string };

const stripNul = (v: string) => v.replace(/\u0000/g, "");

const FORM_INVALID = "Das Formular ist unvollständig. Bitte lade die Seite neu und versuche es noch einmal.";

export function parseRsvpForm(formData: FormData): ParseResult {
  const fieldErrors: FieldErrors = {};
  const entries: [string, string][] = [];
  for (const [k, v] of formData.entries()) {
    // Nullbytes würden SQLite-Text abschneiden („Null\0Byte“ → „Null“) – vorher entfernen.
    if (typeof v === "string") entries.push([k, stripNul(v)]);
    if (entries.length > MAX_FIELDS) return { ok: false, fieldErrors, message: FORM_INVALID };
  }
  const values = new Map(entries);

  function check<T>(schema: z.ZodType<T>, name: string, fallback: T): T {
    const result = schema.safeParse(values.get(name) ?? "");
    if (result.success) return result.data;
    fieldErrors[name] = result.error.issues[0]?.message ?? "Ungültige Eingabe.";
    return fallback;
  }

  const version = versionSchema.safeParse(values.get(fieldName.version));
  if (!version.success) return { ok: false, fieldErrors, message: FORM_INVALID };

  // Personen-IDs und Schlüssel aus den Feldnamen sammeln.
  const guestIds = new Set<number>();
  const newKeys = new Set<string>();
  for (const [name] of entries) {
    const g = /^g\.([^.]+)\./.exec(name);
    if (g) {
      const id = idSchema.safeParse(g[1]);
      if (!id.success) return { ok: false, fieldErrors, message: FORM_INVALID };
      guestIds.add(id.data);
    }
    const n = /^n\.([^.]+)\./.exec(name);
    if (n) {
      if (!keySchema.safeParse(n[1]).success) return { ok: false, fieldErrors, message: FORM_INVALID };
      newKeys.add(n[1]);
    }
  }
  if (newKeys.size > MAX_NEW_GUESTS) return { ok: false, fieldErrors, message: FORM_INVALID };

  function answersFor(prefix: string): Map<number, RsvpAnswer> | null {
    const answers = new Map<number, RsvpAnswer>();
    const pattern = new RegExp(`^${prefix.replace(/\./g, "\\.")}\\.e\\.([^.]+)$`);
    for (const [name, value] of entries) {
      const m = pattern.exec(name);
      if (!m) continue;
      const eventId = idSchema.safeParse(m[1]);
      if (!eventId.success) return null;
      const answer = answerSchema.safeParse(value);
      if (answer.success) answers.set(eventId.data, answer.data);
      else fieldErrors[name] = answer.error.issues[0]?.message ?? "Ungültige Auswahl.";
    }
    return answers;
  }

  const guests: ExistingGuestInput[] = [];
  for (const id of guestIds) {
    const remove = values.get(fieldName.guest(id, "remove")) === "1";
    const answers = answersFor(`g.${id}`);
    if (!answers) return { ok: false, fieldErrors, message: FORM_INVALID };
    if (remove) {
      guests.push({ id, diet: "standard", allergies: "", answers: new Map(), remove: true });
      continue;
    }
    const hasName = values.has(fieldName.guest(id, "first"));
    guests.push({
      id,
      remove: false,
      firstName: hasName ? check(firstNameSchema, fieldName.guest(id, "first"), "") : undefined,
      lastName: hasName ? check(lastNameSchema, fieldName.guest(id, "last"), "") : undefined,
      diet: check(dietSchema, fieldName.guest(id, "diet"), "standard"),
      allergies: check(allergiesSchema, fieldName.guest(id, "allergies"), ""),
      answers,
    });
  }

  const newGuests: NewGuestInput[] = [];
  for (const key of newKeys) {
    const kind = kindSchema.safeParse(values.get(fieldName.newGuest(key, "kind")));
    if (!kind.success) return { ok: false, fieldErrors, message: FORM_INVALID };
    const answers = answersFor(`n.${key}`);
    if (!answers) return { ok: false, fieldErrors, message: FORM_INVALID };
    newGuests.push({
      key,
      kind: kind.data,
      firstName: check(firstNameSchema, fieldName.newGuest(key, "first"), ""),
      lastName: check(lastNameSchema, fieldName.newGuest(key, "last"), ""),
      diet: check(dietSchema, fieldName.newGuest(key, "diet"), kind.data === "child" ? "kinder" : "standard"),
      allergies: check(allergiesSchema, fieldName.newGuest(key, "allergies"), ""),
      answers,
    });
  }

  const message = check(messageSchema, fieldName.message, "");
  const allergyConsent = values.get(fieldName.consent) === "on" || values.get(fieldName.consent) === "1";

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors, message: "Bitte prüfe die markierten Angaben." };
  }
  return { ok: true, data: { version: version.data, guests, newGuests, message, allergyConsent } };
}
