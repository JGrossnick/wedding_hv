"use server";
/**
 * Server Actions für Anmeldung, Erst-Einrichtung und Abmeldung (SECURITY.md §4, §5, §8).
 * Jede Action ist ein öffentlicher POST-Endpunkt: zod-Validierung, Rate-Limit, schmale Rückgabe.
 */
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/client";
import { hashPassword, passwordSchema } from "@/lib/auth/password";
import { readSetupToken, setupTokenMatches } from "@/lib/auth/setup-token";
import { currentIpHash, endSession, startSession } from "@/lib/dal";
import {
  adminExists,
  attemptAdminLogin,
  attemptGuestLogin,
  checkLoginRateLimit,
  createFirstAdmin,
  recordLoginFailure,
} from "@/lib/dal-core";
import { safeNextPath } from "@/lib/safe-redirect";
import type { AuthFormState } from "./auth-state";

const GENERIC_ERROR = "Da ist leider etwas schiefgelaufen. Bitte versuche es gleich noch einmal.";

// ---------------------------------------------------------------------------
// Gast-Login (Formular /login und QR-Seite /l)
// ---------------------------------------------------------------------------
const codeSchema = z.object({ code: z.string().max(64).default(""), next: z.string().max(200).optional() });

/**
 * `next` kommt als verstecktes Formularfeld (nicht per `.bind()`): Eine gebundene Action mit
 * useActionState ließ den Server bei einem Formular-POST ohne JavaScript in eine Endlosschleife
 * laufen (docs/TESTBERICHT.md). Das Ziel wird unten mit safeNextPath geprüft.
 */
export async function loginWithCode(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = codeSchema.safeParse({ code: formData.get("code") ?? "", next: formData.get("next") ?? undefined });
  const code = parsed.success ? parsed.data.code : "";
  const next = parsed.success ? parsed.data.next : undefined;
  if (code.trim() === "") {
    return { status: "error", message: "Bitte gib deinen Code ein.", code: "" };
  }
  try {
    const result = await attemptGuestLogin(db, { code, ipHash: await currentIpHash() });
    if (!result.ok) return { status: "error", message: result.message, code: result.rateLimited ? "" : code };
    await startSession(result.subject);
  } catch (error) {
    console.error("login_error", { kind: "guest", error: error instanceof Error ? error.name : "unknown" });
    return { status: "error", message: GENERIC_ERROR, code };
  }
  // redirect() außerhalb von try/catch (Next-Doku).
  redirect(safeNextPath(next));
}

// ---------------------------------------------------------------------------
// Admin-Login (Name + Passwort)
// ---------------------------------------------------------------------------
const adminLoginSchema = z.object({
  name: z.string().trim().min(1, "Bitte gib deinen Namen ein.").max(60, "Der Name ist zu lang."),
  password: z.string().min(1, "Bitte gib dein Passwort ein.").max(200, "Das Passwort ist zu lang."),
});

export async function loginAdmin(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = adminLoginSchema.safeParse({ name: formData.get("name") ?? "", password: formData.get("password") ?? "" });
  const name = typeof formData.get("name") === "string" ? String(formData.get("name")).slice(0, 60) : "";
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { status: "error", message: "Bitte fülle beide Felder aus.", fieldErrors, name };
  }
  try {
    const result = await attemptAdminLogin(db, { ...parsed.data, ipHash: await currentIpHash() });
    if (!result.ok) return { status: "error", message: result.message, name };
    await startSession(result.subject);
  } catch (error) {
    console.error("login_error", { kind: "admin", error: error instanceof Error ? error.name : "unknown" });
    return { status: "error", message: GENERIC_ERROR, name };
  }
  redirect("/admin");
}

// ---------------------------------------------------------------------------
// Erst-Einrichtung (erster Admin) – SECURITY.md §4.4
// ---------------------------------------------------------------------------
const setupSchema = z
  .object({
    token: z.string().min(1, "Bitte gib den Einrichtungs-Code ein.").max(200),
    name: z
      .string()
      .trim()
      .min(2, "Bitte gib einen Namen mit mindestens 2 Zeichen ein.")
      .max(60, "Der Name darf höchstens 60 Zeichen haben."),
    password: passwordSchema,
    passwordRepeat: z.string().max(200),
  })
  .refine((v) => v.password === v.passwordRepeat, {
    path: ["passwordRepeat"],
    message: "Die beiden Passwörter stimmen nicht überein.",
  });

export async function setupFirstAdmin(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const expected = readSetupToken();
  // Gesperrt, sobald es einen Admin gibt oder kein Token gesetzt ist (Prüfung auch hier, nicht nur in der Seite).
  if (!expected || (await adminExists(db))) {
    return { status: "error", message: "Die Einrichtung ist abgeschlossen oder deaktiviert." };
  }
  const name = typeof formData.get("name") === "string" ? String(formData.get("name")).slice(0, 60) : "";
  const parsed = setupSchema.safeParse({
    token: formData.get("token") ?? "",
    name: formData.get("name") ?? "",
    password: formData.get("password") ?? "",
    passwordRepeat: formData.get("passwordRepeat") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { status: "error", message: "Bitte prüfe die markierten Angaben.", fieldErrors, name };
  }

  const ipHash = await currentIpHash();
  const gate = await checkLoginRateLimit(db, "admin", ipHash);
  if (!gate.allowed) return { status: "error", message: gate.message, name };
  if (!setupTokenMatches(parsed.data.token, expected)) {
    await recordLoginFailure(db, "admin", ipHash);
    return {
      status: "error",
      message: "Der Einrichtungs-Code stimmt nicht.",
      fieldErrors: { token: "Der Einrichtungs-Code stimmt nicht." },
      name,
    };
  }

  const adminId = await createFirstAdmin(db, parsed.data.name, await hashPassword(parsed.data.password));
  if (adminId === null) return { status: "error", message: "Die Einrichtung ist bereits abgeschlossen." };
  await startSession({ kind: "admin", adminId });
  redirect("/admin");
}

// ---------------------------------------------------------------------------
// Abmelden (POST, nie GET)
// ---------------------------------------------------------------------------
export async function logout(): Promise<void> {
  const kind = await endSession();
  redirect(kind === "admin" ? "/admin/login" : "/login");
}
