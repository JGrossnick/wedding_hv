"use server";
/**
 * Zusage speichern (Logik-Regeln 2, 3, 4, 6). Haushalt und Sitzung kommen AUSSCHLIESSLICH aus
 * der DAL; das Formular liefert nur Antworten. Regeln: src/lib/rsvp/rules.ts.
 */
import { refresh } from "next/cache";
import { db } from "@/db/client";
import { loadSettingsFresh } from "@/lib/content";
import { renewCurrentSession, requireGuest } from "@/lib/dal";
import { parseRsvpForm } from "@/lib/rsvp/form";
import { loadRsvpView, saveRsvp, summarizeRsvp } from "@/lib/rsvp/store";
import type { RsvpActionState } from "@/lib/rsvp/types";


export async function submitRsvp(_prev: RsvpActionState, formData: FormData): Promise<RsvpActionState> {
  const viewer = await requireGuest();
  await renewCurrentSession();
  const nonce = Date.now();

  const parsed = parseRsvpForm(formData);
  if (!parsed.ok) return { status: "error", message: parsed.message, fieldErrors: parsed.fieldErrors, nonce };

  // Frist und Einstellungen frisch (ungecacht) lesen – Regel 3 wird serverseitig erzwungen.
  const settings = await loadSettingsFresh();
  let result;
  try {
    result = await saveRsvp(db, {
      householdId: viewer.householdId,
      sessionId: viewer.sessionId,
      deadline: new Date(settings.rsvp_deadline),
      submission: parsed.data,
    });
  } catch (error) {
    console.error("rsvp_save_failed", { household: viewer.householdId, error: error instanceof Error ? error.name : "unknown" });
    return { status: "error", message: "Das Speichern hat leider nicht geklappt. Bitte versuche es gleich noch einmal.", nonce };
  }

  if (!result.ok) {
    if (result.code === "conflict" || result.code === "deadline") {
      refresh(); // aktuellen Stand neu laden, nichts überschreiben
      return { status: result.code, message: result.message, nonce };
    }
    return { status: "error", message: result.message, fieldErrors: result.fieldErrors, nonce };
  }

  refresh();
  const view = await loadRsvpView(db, viewer.householdId);
  return {
    status: "success",
    message: "Danke! Deine Antwort ist gespeichert. Du kannst sie bis zur Frist jederzeit ändern.",
    summary: view ? summarizeRsvp(view).map((s) => ({ ...s, answers: s.answers.filter((a) => a.answer !== "offen") as { event: string; answer: "zugesagt" | "abgesagt" }[] })) : [],
    nonce,
  };
}
