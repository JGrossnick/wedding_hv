"use server";
/** Admin: Einstellungen speichern, Admins verwalten, eigenes Passwort ändern. */
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db/client";
import { SETTING_KEYS, type SettingKey } from "@/db/settings-keys";
import { changeOwnPassword, createAdmin, setAdminDisabled } from "@/lib/admin/admins";
import { parseId } from "@/lib/admin/ids";
import { saveSettings } from "@/lib/admin/settings";
import { hashPassword, passwordSchema } from "@/lib/auth/password";
import { CONTENT_TAGS } from "@/lib/content";
import { deadlineLocalToDate, toZonedOffsetIso, zonedLocalToDate } from "@/lib/datetime";
import { audit, currentIpHash, renewCurrentSession, requireAdmin } from "@/lib/dal";
import { GENERIC_ERROR, VALIDATION_ERROR, fail, ok, text, zodFieldErrors, type FormState } from "@/lib/form-state";
import { BOOL_KEYS, DATETIME_KEYS, HIDDEN_KEYS, MB_KEYS } from "./fields";

/** Formularwerte → gespeicherte Texte (Datum/Uhrzeit, Ja/Nein, MB → Bytes). */
function readSettings(formData: FormData): { input: Record<string, string>; errors: Record<string, string> } {
  const input: Record<string, string> = {};
  const errors: Record<string, string> = {};
  for (const key of SETTING_KEYS) {
    if (HIDDEN_KEYS.includes(key)) continue;
    const raw = text(formData, key).trim();
    if (BOOL_KEYS.includes(key)) {
      input[key] = formData.get(key) === "on" ? "true" : "false";
    } else if (DATETIME_KEYS.includes(key)) {
      // Frist gilt bis zum Ende der eingegebenen Minute (sonst rückt sie bei jedem Speichern 59 s vor).
      const date = key === "rsvp_deadline" ? deadlineLocalToDate(raw) : zonedLocalToDate(raw);
      if (!date) errors[key] = "Bitte Datum und Uhrzeit angeben.";
      else input[key] = toZonedOffsetIso(date);
    } else if (MB_KEYS.includes(key)) {
      const mb = Number(raw.replace(",", "."));
      if (!raw || !Number.isFinite(mb) || mb <= 0) errors[key] = "Bitte eine Zahl in MB angeben.";
      else input[key] = String(Math.round(mb * 1_000_000));
    } else {
      input[key] = raw;
    }
  }
  return { input, errors };
}

const MB_RANGE_MESSAGES: Partial<Record<SettingKey, string>> = {
  photo_storage_limit_bytes: "Bitte einen Wert zwischen 11 und 53 000 MB angeben.",
  upload_max_bytes: "Bitte einen Wert zwischen 0,2 und 52 MB angeben.",
};

export async function saveSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  await renewCurrentSession();
  const { input, errors } = readSettings(formData);
  if (Object.keys(errors).length > 0) return fail(VALIDATION_ERROR, errors);
  const result = await saveSettings(db, input);
  if (!result.ok) {
    if (result.problems.length > 0) return fail(result.problems.join(" "));
    const fieldErrors: Record<string, string> = {};
    for (const [k, v] of Object.entries(result.fieldErrors)) {
      // Grenzen in MB statt Bytes melden.
      fieldErrors[k] = MB_RANGE_MESSAGES[k as SettingKey] ?? v ?? "Ungültiger Wert.";
    }
    return fail(VALIDATION_ERROR, fieldErrors);
  }
  if (result.changed.length > 0) {
    await audit(admin, "settings.update", "settings", result.changed.join(","));
    updateTag(CONTENT_TAGS.settings);
  }
  refresh();
  return ok(result.changed.length > 0 ? "Einstellungen gespeichert." : "Es gab keine Änderungen.");
}

// ---------------------------------------------------------------------------
// Admins
// ---------------------------------------------------------------------------
const newAdminSchema = z
  .object({
    name: z.string().trim().min(2, "Bitte gib einen Namen mit mindestens 2 Zeichen ein.").max(60, "Höchstens 60 Zeichen."),
    password: passwordSchema,
    passwordRepeat: z.string().max(200),
  })
  .refine((v) => v.password === v.passwordRepeat, { path: ["passwordRepeat"], message: "Die beiden Passwörter stimmen nicht überein." });

export async function createAdminAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = newAdminSchema.safeParse({
    name: text(formData, "name"),
    password: text(formData, "password"),
    passwordRepeat: text(formData, "passwordRepeat"),
  });
  if (!parsed.success) return fail(VALIDATION_ERROR, zodFieldErrors(parsed.error));
  const result = await createAdmin(db, parsed.data.name, await hashPassword(parsed.data.password));
  if (!result.ok) return fail(VALIDATION_ERROR, { name: "Diesen Namen gibt es schon." });
  await audit(admin, "admin.create", "admin", result.id);
  refresh();
  return ok(`${parsed.data.name} kann sich jetzt unter /admin/login anmelden.`);
}

export async function setAdminDisabledAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = parseId(text(formData, "id"));
  const disabled = text(formData, "disabled") === "true";
  if (!id) return fail(GENERIC_ERROR);
  const result = await setAdminDisabled(db, admin.adminId, id, disabled);
  if (!result.ok) {
    return fail(
      result.reason === "self"
        ? "Du kannst dich nicht selbst deaktivieren."
        : result.reason === "last"
          ? "Der letzte aktive Admin kann nicht deaktiviert werden."
          : "Diesen Admin gibt es nicht mehr.",
    );
  }
  refresh();
  return ok(disabled ? "Der Admin wurde deaktiviert und abgemeldet." : "Der Admin ist wieder aktiv.");
}

const passwordChangeSchema = z
  .object({
    current: z.string().min(1, "Bitte gib dein aktuelles Passwort ein.").max(200),
    password: passwordSchema,
    passwordRepeat: z.string().max(200),
  })
  .refine((v) => v.password === v.passwordRepeat, { path: ["passwordRepeat"], message: "Die beiden Passwörter stimmen nicht überein." });

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const parsed = passwordChangeSchema.safeParse({
    current: text(formData, "current"),
    password: text(formData, "password"),
    passwordRepeat: text(formData, "passwordRepeat"),
  });
  if (!parsed.success) return fail(VALIDATION_ERROR, zodFieldErrors(parsed.error));
  const result = await changeOwnPassword(db, admin.adminId, admin.sessionId, parsed.data.current, await hashPassword(parsed.data.password), {
    ipHash: await currentIpHash(),
  });
  if (!result.ok) {
    if (result.reason === "rate_limited") return fail(result.message);
    return result.reason === "wrong_password"
      ? fail(VALIDATION_ERROR, { current: "Das aktuelle Passwort stimmt nicht." })
      : fail(GENERIC_ERROR);
  }
  return ok("Dein Passwort ist geändert. Andere Geräte wurden abgemeldet.");
}
