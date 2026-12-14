/**
 * Typen und Konstanten für das Zusageformular (rein, ohne DB – auch im Client nutzbar).
 */
// Nur Typ-Import: diese Datei wird auch im Client-Bundle genutzt (kein drizzle im Browser).
import type { Diet } from "@/db/schema";

export const RSVP_ANSWERS = ["zugesagt", "abgesagt"] as const;
export type RsvpAnswer = (typeof RSVP_ANSWERS)[number];

export const NEW_GUEST_KINDS = ["companion", "child"] as const;
export type NewGuestKind = (typeof NEW_GUEST_KINDS)[number];

/** Obergrenze für vom Haushalt selbst angelegte Kinder (Schutz vor Spam; Admin kann mehr anlegen). */
export const MAX_SELF_ADDED_CHILDREN = 8;
export const NAME_MAX = 60;
export const ALLERGIES_MAX = 300;
export const MESSAGE_MAX = 2000;

export const DIET_LABELS: Record<Diet, string> = {
  standard: "Alles, auch Fleisch",
  vegetarisch: "Vegetarisch",
  vegan: "Vegan",
  pescetarisch: "Pescetarisch (Fisch, kein Fleisch)",
  kinder: "Kinderessen",
};
export const DIET_SELECT_OPTIONS = (Object.keys(DIET_LABELS) as Diet[]).map((value) => ({ value, label: DIET_LABELS[value] }));

export const ANSWER_LABELS: Record<RsvpAnswer | "offen", string> = {
  zugesagt: "Kommt",
  abgesagt: "Kommt nicht",
  offen: "Noch offen",
};

/** Angaben zu einer bestehenden Person (aus dem Formular). */
export type ExistingGuestInput = {
  id: number;
  /** Nur für vom Haushalt angelegte Personen ausgewertet. */
  firstName?: string;
  lastName?: string;
  diet: Diet;
  allergies: string;
  answers: Map<number, RsvpAnswer>;
  remove: boolean;
};

/** Neue Begleitperson bzw. neues Kind (aus dem Formular). */
export type NewGuestInput = {
  key: string;
  kind: NewGuestKind;
  firstName: string;
  lastName: string;
  diet: Diet;
  allergies: string;
  answers: Map<number, RsvpAnswer>;
};

export type RsvpSubmission = {
  version: number;
  guests: ExistingGuestInput[];
  newGuests: NewGuestInput[];
  message: string;
  allergyConsent: boolean;
};

/** Serverseitig geladener Stand des Haushalts – Grundlage aller Regeln. */
export type HouseholdRsvpContext = {
  householdId: number;
  maxCompanions: number;
  childrenAllowed: boolean;
  deadline: Date;
  /** 0 = noch nie gespeichert (keine Zeile in household_responses). */
  currentVersion: number;
  currentConsentAt: string | null;
  guests: {
    id: number;
    householdId: number;
    firstName: string;
    lastName: string;
    isChild: boolean;
    isCompanion: boolean;
    addedByHousehold: boolean;
  }[];
  /** Programmpunkte, zu denen der Haushalt eingeladen ist UND die eine Zusage erlauben. */
  rsvpEventIds: number[];
  /** Alle Programmpunkte, zu denen der Haushalt eingeladen ist (für das Aufräumen alter Zusagen). */
  invitedEventIds: number[];
};

export type FieldErrors = Record<string, string>;

/** Feldnamen im Formular – zentral, damit Formular, Parser und Fehlermeldungen übereinstimmen. */
export const fieldName = {
  version: "version",
  message: "message",
  consent: "allergyConsent",
  companions: "companions",
  children: "children",
  guest: (id: number, part: "first" | "last" | "diet" | "allergies" | "remove") => `g.${id}.${part}`,
  guestAnswer: (id: number, eventId: number) => `g.${id}.e.${eventId}`,
  newGuest: (key: string, part: "kind" | "first" | "last" | "diet" | "allergies") => `n.${key}.${part}`,
  newGuestAnswer: (key: string, eventId: number) => `n.${key}.e.${eventId}`,
};

export type RsvpActionState = {
  status: "idle" | "success" | "error" | "conflict" | "deadline";
  message?: string;
  fieldErrors?: FieldErrors;
  /** Zusammenfassung nach dem Speichern: Person → Programmpunkt → Antwort. */
  summary?: { name: string; answers: { event: string; answer: RsvpAnswer }[] }[];
  /** Zähler, damit der Client bei jeder Antwort fokussieren kann. */
  nonce?: number;
};
