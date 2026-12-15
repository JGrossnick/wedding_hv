/**
 * Einheitliche Rückgabe der Formular-Actions (SECURITY.md §8.5: nur Meldungen, keine DB-Zeilen).
 * Kein "server-only": wird auch von Client-Formularen importiert.
 */
import type { z } from "zod";

export type FormState = {
  status: "idle" | "success" | "error" | "conflict";
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Zähler, damit der Client nach jeder Antwort den Hinweis fokussieren kann. */
  nonce?: number;
  /** Optionale Zusatzdaten für die Anzeige (z. B. neu erzeugter Code, neue ID). */
  data?: Record<string, string | number>;
};

export const INITIAL_FORM_STATE: FormState = { status: "idle" };

export const GENERIC_ERROR = "Da ist leider etwas schiefgelaufen. Bitte versuche es gleich noch einmal.";
export const VALIDATION_ERROR = "Bitte prüfe die markierten Angaben.";
export const CONFLICT_ERROR =
  "Jemand anderes hat diesen Eintrag gerade geändert. Wir haben den aktuellen Stand geladen – bitte prüfe ihn und speichere dann noch einmal.";
export const FORBIDDEN_ERROR = "Dafür fehlt dir leider die Berechtigung.";

export function ok(message: string, data?: FormState["data"]): FormState {
  return { status: "success", message, nonce: Date.now(), ...(data ? { data } : {}) };
}

export function fail(message: string, fieldErrors?: Record<string, string>): FormState {
  return { status: "error", message, nonce: Date.now(), ...(fieldErrors ? { fieldErrors } : {}) };
}

export function conflict(message: string = CONFLICT_ERROR): FormState {
  return { status: "conflict", message, nonce: Date.now() };
}

/** zod-Fehler → erstes Problem je Feld (Pfad mit „.“ verbunden). */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_form";
    out[key] ??= issue.message;
  }
  return out;
}

/** FormData-Checkbox → boolean (ungesetzt = false). */
export function checkbox(formData: FormData, name: string): boolean {
  const v = formData.get(name);
  return v === "on" || v === "1" || v === "true";
}

/** FormData-Text (null/Datei → ""). Nullbytes werden entfernt (SQLite schneidet Text sonst dort ab). */
export function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.replace(/\u0000/g, "") : "";
}
