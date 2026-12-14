/**
 * Fachregeln der Zusage (PLAN Logik-Regeln 2, 3, 4, 6 + Einwilligung Allergien) –
 * reine Funktion ohne DB, vollständig unit-getestet (tests/unit/rsvp-rules.test.ts).
 *
 * Eingabe: der serverseitig geladene Stand des Haushalts (`HouseholdRsvpContext`) und die
 * geparste Formular-Eingabe. Ausgabe: entweder ein Schreibplan oder ein Fehler mit Code.
 */
import type { Diet } from "@/db/schema";
import {
  MAX_SELF_ADDED_CHILDREN,
  fieldName,
  type FieldErrors,
  type HouseholdRsvpContext,
  type NewGuestKind,
  type RsvpAnswer,
  type RsvpSubmission,
} from "./types";

export type RsvpPlan = {
  updates: { id: number; firstName?: string; lastName?: string; diet: Diet; allergies: string | null }[];
  removals: number[];
  inserts: {
    key: string;
    kind: NewGuestKind;
    firstName: string;
    lastName: string;
    diet: Diet;
    allergies: string | null;
  }[];
  /** guestRef: bestehende ID oder Schlüssel einer neuen Person. */
  answers: { guestRef: { id: number } | { key: string }; eventId: number; status: RsvpAnswer }[];
  message: string | null;
  allergyConsentAt: string | null;
  submittedAt: string;
};

export type RsvpErrorCode = "deadline" | "conflict" | "forbidden" | "validation";

export type RsvpEvaluation =
  | { ok: true; plan: RsvpPlan }
  | { ok: false; code: RsvpErrorCode; message: string; fieldErrors?: FieldErrors };

export const RSVP_MESSAGES = {
  deadline:
    "Die Frist für Antworten ist leider abgelaufen. Bitte melde dich direkt beim Brautpaar, wenn sich etwas geändert hat.",
  conflict:
    "Jemand aus deinem Haushalt hat die Antwort gerade eben geändert. Wir haben dir den aktuellen Stand geladen – bitte prüfe ihn und speichere dann noch einmal.",
  forbidden: "Diese Angaben passen nicht zu deiner Einladung. Bitte lade die Seite neu.",
  validation: "Bitte prüfe die markierten Angaben.",
} as const satisfies Record<RsvpErrorCode, string>;

/** Liegt `now` nach der Frist? (Logik-Regel 3) */
export function isAfterDeadline(deadline: Date, now: Date): boolean {
  return now.getTime() > deadline.getTime();
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function evaluateRsvp(ctx: HouseholdRsvpContext, sub: RsvpSubmission, now: Date): RsvpEvaluation {
  // Regel 3: Frist – serverseitig, vor allem anderen.
  if (isAfterDeadline(ctx.deadline, now)) return { ok: false, code: "deadline", message: RSVP_MESSAGES.deadline };

  // Regel 6: optimistische Versionsprüfung.
  if (sub.version !== ctx.currentVersion) return { ok: false, code: "conflict", message: RSVP_MESSAGES.conflict };

  const forbidden = (): RsvpEvaluation => ({ ok: false, code: "forbidden", message: RSVP_MESSAGES.forbidden });
  const known = new Map(ctx.guests.map((g) => [g.id, g]));
  const rsvpEvents = new Set(ctx.rsvpEventIds);

  // Regel 2: nur Personen des EIGENEN Haushalts …
  const submitted = new Set<number>();
  for (const g of sub.guests) {
    const guest = known.get(g.id);
    if (!guest || guest.householdId !== ctx.householdId) return forbidden();
    if (g.remove && !guest.addedByHousehold) return forbidden(); // vom Admin angelegte Personen nicht löschbar
    submitted.add(g.id);
  }
  // Jede Person des Haushalts muss im Formular stehen. Fehlt eine, hat inzwischen jemand
  // (z. B. ein Admin) eine Person ergänzt → wie ein Versionskonflikt behandeln (neu laden).
  if (ctx.guests.some((g) => !submitted.has(g.id))) {
    return { ok: false, code: "conflict", message: RSVP_MESSAGES.conflict };
  }

  // … und nur für eingeladene Programmpunkte mit Zusage.
  const allAnswers = [...sub.guests.filter((g) => !g.remove), ...sub.newGuests].flatMap((g) => [...g.answers.keys()]);
  if (allAnswers.some((eventId) => !rsvpEvents.has(eventId))) return forbidden();

  const fieldErrors: FieldErrors = {};

  // Regel 4: Begleitpersonen bis max_companions, Kinder nur wenn erlaubt.
  const removed = new Set(sub.guests.filter((g) => g.remove).map((g) => g.id));
  const remaining = ctx.guests.filter((g) => !removed.has(g.id));
  const newCompanions = sub.newGuests.filter((g) => g.kind === "companion").length;
  const newChildren = sub.newGuests.filter((g) => g.kind === "child").length;
  const companionsAfter = remaining.filter((g) => g.isCompanion).length + newCompanions;
  if (newCompanions > 0 && companionsAfter > ctx.maxCompanions) {
    fieldErrors[fieldName.companions] =
      ctx.maxCompanions === 0
        ? "Für deine Einladung ist leider keine zusätzliche Begleitperson vorgesehen."
        : `Ihr könnt höchstens ${ctx.maxCompanions} ${plural(ctx.maxCompanions, "Begleitperson", "Begleitpersonen")} mitbringen.`;
  }
  if (newChildren > 0 && !ctx.childrenAllowed) {
    fieldErrors[fieldName.children] = "Für deine Einladung sind leider keine weiteren Kinder vorgesehen.";
  } else if (
    newChildren > 0 &&
    remaining.filter((g) => g.isChild && g.addedByHousehold).length + newChildren > MAX_SELF_ADDED_CHILDREN
  ) {
    fieldErrors[fieldName.children] = `Bitte trage höchstens ${MAX_SELF_ADDED_CHILDREN} Kinder selbst ein – für mehr melde dich beim Brautpaar.`;
  }

  // Vollständigkeit: jede verbleibende Person beantwortet jeden Programmpunkt.
  for (const g of sub.guests) {
    if (g.remove) continue;
    for (const eventId of ctx.rsvpEventIds) {
      if (!g.answers.has(eventId)) fieldErrors[fieldName.guestAnswer(g.id, eventId)] ??= "Bitte wähle „Ich komme“ oder „Ich komme nicht“.";
    }
  }
  for (const g of sub.newGuests) {
    for (const eventId of ctx.rsvpEventIds) {
      if (!g.answers.has(eventId)) fieldErrors[fieldName.newGuestAnswer(g.key, eventId)] ??= "Bitte wähle „Ich komme“ oder „Ich komme nicht“.";
    }
  }

  // Einwilligung (Art. 9 DSGVO): Pflicht, sobald irgendeine Allergie eingetragen ist.
  const anyAllergy = [...sub.guests.filter((g) => !g.remove), ...sub.newGuests].some((g) => g.allergies.trim() !== "");
  if (anyAllergy && !sub.allergyConsent) {
    fieldErrors[fieldName.consent] =
      "Bitte bestätige die Einwilligung – oder lass die Allergie-Felder leer.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, code: "validation", message: RSVP_MESSAGES.validation, fieldErrors };
  }

  const nowIso = now.toISOString();
  const plan: RsvpPlan = {
    updates: sub.guests
      .filter((g) => !g.remove)
      .map((g) => {
        const editable = known.get(g.id)!.addedByHousehold;
        return {
          id: g.id,
          ...(editable && g.firstName !== undefined ? { firstName: g.firstName, lastName: g.lastName ?? "" } : {}),
          diet: g.diet,
          allergies: g.allergies.trim() || null,
        };
      }),
    removals: [...removed],
    inserts: sub.newGuests.map((g) => ({
      key: g.key,
      kind: g.kind,
      firstName: g.firstName,
      lastName: g.lastName,
      diet: g.diet,
      allergies: g.allergies.trim() || null,
    })),
    answers: [
      ...sub.guests
        .filter((g) => !g.remove)
        .flatMap((g) => [...g.answers].map(([eventId, status]) => ({ guestRef: { id: g.id }, eventId, status }))),
      ...sub.newGuests.flatMap((g) =>
        [...g.answers].map(([eventId, status]) => ({ guestRef: { key: g.key }, eventId, status })),
      ),
    ],
    message: sub.message.trim() || null,
    // Einwilligung nur speichern, solange Allergien eingetragen sind; jedes Bestätigen erneuert den Zeitpunkt.
    allergyConsentAt: anyAllergy ? nowIso : null,
    submittedAt: nowIso,
  };
  return { ok: true, plan };
}
