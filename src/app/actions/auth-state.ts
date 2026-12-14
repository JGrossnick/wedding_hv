/** Rückgabe der Login-/Setup-Actions (nur Meldungen, keine DB-Daten). */
export type AuthFormState = {
  status: "idle" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Eingegebener Gast-Code zum Vorbefüllen nach einem Fehler (nur an den Absender zurück). */
  code?: string;
  /** Eingegebener Admin-Name zum Vorbefüllen. */
  name?: string;
};

export const INITIAL_AUTH_STATE: AuthFormState = { status: "idle" };
