/**
 * Haushalte, Personen, Einladungen und Codes verwalten (nur Admin – Aufrufer prüft
 * `requireAdmin()`). DB-gebunden ohne Request, testbar gegen eine Temp-DB.
 *
 * Codes: nur HMAC-Hash + AES-GCM-Chiffrat mit AAD = Haushalts-ID (wie scripts/seed.ts).
 * Haushaltsdaten werden NIE gecacht (SECURITY.md §7 Regel 4).
 */
import "server-only";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import {
  events,
  guests,
  householdEvents,
  householdResponses,
  households,
  rsvps,
  sessions,
  type Diet,
} from "@/db/schema";
import { decryptCodeForPrint, encryptCodeForPrint, generateGuestCode, hashGuestCode } from "@/lib/auth/codes";
import type { Db, DbOrTx } from "@/lib/dal-core";

export type HouseholdInput = {
  displayName: string;
  notes: string | null;
  canPost: boolean;
  canUpload: boolean;
  maxCompanions: number;
  childrenAllowed: boolean;
  eventIds: number[];
};

export type GuestInput = {
  firstName: string;
  lastName: string;
  isChild: boolean;
  isCompanion: boolean;
  diet: Diet;
};

const MAX_CODE_ATTEMPTS = 8;

function isUniqueViolation(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.message} ${(error as { cause?: unknown }).cause ?? ""}` : "";
  return /UNIQUE constraint failed/i.test(msg);
}

/** Nur existierende Programmpunkt-IDs übernehmen (Formular ist nicht vertrauenswürdig). */
async function existingEventIds(db: DbOrTx, ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await db.select({ id: events.id }).from(events).where(inArray(events.id, [...new Set(ids)]));
  return rows.map((r) => r.id);
}

/**
 * Legt einen Haushalt mit neuem Code an. Liefert ID und Klartext-Code (nur zur Anzeige
 * direkt danach; gespeichert werden Hash + Chiffrat).
 */
export async function createHousehold(db: Db, input: HouseholdInput): Promise<{ id: number; code: string }> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = generateGuestCode();
    try {
      return await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(households)
          .values({
            displayName: input.displayName,
            notes: input.notes,
            codeHash: hashGuestCode(code),
            codeHint: code.slice(-2),
            canPost: input.canPost,
            canUpload: input.canUpload,
            maxCompanions: input.maxCompanions,
            childrenAllowed: input.childrenAllowed,
          })
          .returning({ id: households.id });
        await tx
          .update(households)
          .set({ encryptedCode: encryptCodeForPrint(code, String(row.id)) })
          .where(eq(households.id, row.id));
        const eventIds = await existingEventIds(tx, input.eventIds);
        if (eventIds.length > 0) {
          await tx.insert(householdEvents).values(eventIds.map((eventId) => ({ householdId: row.id, eventId })));
        }
        return { id: row.id, code };
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error; // Kollision des Codes → neuer Versuch
    }
  }
  throw new Error("createHousehold: kein freier Code gefunden");
}

export type UpdateResult = { ok: true; version: number } | { ok: false; reason: "conflict" | "missing" };

/**
 * Aktualisiert Haushaltsdaten + Einladungen mit optimistischer Versionsprüfung
 * (`UPDATE … WHERE version = ?`). Entfernte Einladungen löschen die zugehörigen Zusagen.
 */
export async function updateHousehold(db: Db, id: number, version: number, input: HouseholdInput): Promise<UpdateResult> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(households)
      .set({
        displayName: input.displayName,
        notes: input.notes,
        canPost: input.canPost,
        canUpload: input.canUpload,
        maxCompanions: input.maxCompanions,
        childrenAllowed: input.childrenAllowed,
        version: sql`${households.version} + 1`,
      })
      .where(and(eq(households.id, id), eq(households.version, version)))
      .returning({ version: households.version });
    if (updated.length !== 1) {
      const exists = await tx.select({ id: households.id }).from(households).where(eq(households.id, id)).get();
      return { ok: false, reason: exists ? "conflict" : "missing" } as const;
    }
    await setInvitations(tx, id, input.eventIds);
    await bumpResponseVersion(tx, id);
    return { ok: true, version: updated[0].version } as const;
  });
}

/**
 * Setzt die Einladungen eines Haushalts genau auf `eventIds`. Für entfernte Einladungen
 * werden die Zusagen aller Personen des Haushalts gelöscht (sonst „Geister-Zusagen“).
 */
export async function setInvitations(db: DbOrTx, householdId: number, eventIds: number[]): Promise<void> {
  const wanted = await existingEventIds(db, eventIds);
  const current = (
    await db.select({ eventId: householdEvents.eventId }).from(householdEvents).where(eq(householdEvents.householdId, householdId))
  ).map((r) => r.eventId);
  const removed = current.filter((e) => !wanted.includes(e));
  const added = wanted.filter((e) => !current.includes(e));
  if (removed.length > 0) {
    await db
      .delete(householdEvents)
      .where(and(eq(householdEvents.householdId, householdId), inArray(householdEvents.eventId, removed)));
    const guestIds = db.select({ id: guests.id }).from(guests).where(eq(guests.householdId, householdId));
    await db.delete(rsvps).where(and(inArray(rsvps.guestId, guestIds), inArray(rsvps.eventId, removed)));
  }
  if (added.length > 0) {
    await db.insert(householdEvents).values(added.map((eventId) => ({ householdId, eventId })));
  }
  // Sicherheitsnetz: Zusagen zu nicht (mehr) eingeladenen Punkten entfernen.
  const guestIds = db.select({ id: guests.id }).from(guests).where(eq(guests.householdId, householdId));
  await db
    .delete(rsvps)
    .where(and(inArray(rsvps.guestId, guestIds), wanted.length > 0 ? notInArray(rsvps.eventId, wanted) : sql`1 = 1`));
}

/** Haushalt löschen (Personen, Zusagen, Sitzungen per Cascade; Beiträge/Fotos bleiben). */
export async function deleteHousehold(db: DbOrTx, id: number): Promise<boolean> {
  const result = await db.delete(households).where(eq(households.id, id)).returning({ id: households.id });
  return result.length === 1;
}

/** Version +1 (z. B. nach Änderungen an Personen), damit offene Formulare einen Konflikt melden. */
async function bumpVersion(db: DbOrTx, householdId: number) {
  await db.update(households).set({ version: sql`${households.version} + 1` }).where(eq(households.id, householdId));
  await bumpResponseVersion(db, householdId);
}

/**
 * Zählt auch die Version des Zusage-Formulars hoch. Sonst würde ein beim Gast noch offenes
 * Formular eine Admin-Änderung (z. B. Essenswunsch, Einladungen) beim Speichern still
 * überschreiben – so meldet es einen Konflikt und zeigt nach dem Neuladen den neuen Stand.
 * Gibt es noch keine Antwort, entsteht eine leere Zeile (submittedAt bleibt null = „offen“).
 */
async function bumpResponseVersion(db: DbOrTx, householdId: number) {
  await db
    .insert(householdResponses)
    .values({ householdId, version: 1 })
    .onConflictDoUpdate({ target: householdResponses.householdId, set: { version: sql`${householdResponses.version} + 1` } });
}

export async function addGuest(db: Db, householdId: number, input: GuestInput): Promise<number | null> {
  return db.transaction(async (tx) => {
    const exists = await tx.select({ id: households.id }).from(households).where(eq(households.id, householdId)).get();
    if (!exists) return null;
    const max = await tx
      .select({ n: sql<number>`coalesce(max(${guests.sortOrder}), -1)`.mapWith(Number) })
      .from(guests)
      .where(and(eq(guests.householdId, householdId), eq(guests.addedByHousehold, false)))
      .get();
    const [row] = await tx
      .insert(guests)
      .values({ householdId, ...input, addedByHousehold: false, sortOrder: (max?.n ?? -1) + 1 })
      .returning({ id: guests.id });
    await bumpVersion(tx, householdId);
    return row.id;
  });
}

/** Person bearbeiten – nur innerhalb des angegebenen Haushalts (IDOR-Schutz). */
export async function updateGuest(db: Db, householdId: number, guestId: number, input: GuestInput): Promise<boolean> {
  return db.transaction(async (tx) => {
    const res = await tx
      .update(guests)
      .set(input)
      .where(and(eq(guests.id, guestId), eq(guests.householdId, householdId)))
      .returning({ id: guests.id });
    if (res.length === 1) await bumpVersion(tx, householdId);
    return res.length === 1;
  });
}

export async function deleteGuest(db: Db, householdId: number, guestId: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    const res = await tx
      .delete(guests)
      .where(and(eq(guests.id, guestId), eq(guests.householdId, householdId)))
      .returning({ id: guests.id });
    if (res.length === 1) await bumpVersion(tx, householdId);
    return res.length === 1;
  });
}

/**
 * Neuen Code erzeugen: neuer Hash + Chiffrat UND alle Sitzungen des Haushalts löschen –
 * in EINER Transaktion (SECURITY.md §5 Widerruf). Liefert den neuen Klartext-Code.
 */
export async function regenerateCode(db: Db, householdId: number): Promise<string | null> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = generateGuestCode();
    try {
      return await db.transaction(async (tx) => {
        const res = await tx
          .update(households)
          .set({
            codeHash: hashGuestCode(code),
            codeHint: code.slice(-2),
            encryptedCode: encryptCodeForPrint(code, String(householdId)),
            version: sql`${households.version} + 1`,
          })
          .where(eq(households.id, householdId))
          .returning({ id: households.id });
        if (res.length !== 1) return null;
        await tx.delete(sessions).where(eq(sessions.householdId, householdId));
        return code;
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new Error("regenerateCode: kein freier Code gefunden");
}

/** „Alle Gäste abmelden“: löscht alle Gast-Sitzungen (Admins bleiben angemeldet). */
export async function logoutAllGuests(db: DbOrTx): Promise<number> {
  const res = await db.delete(sessions).where(eq(sessions.subjectKind, "household")).returning({ id: sessions.id });
  return res.length;
}

/** Entschlüsselt den Druck-Code; bei fehlendem/beschädigtem Chiffrat null. */
export function revealCode(encryptedCode: string | null, householdId: number): string | null {
  if (!encryptedCode) return null;
  try {
    return decryptCodeForPrint(encryptedCode, String(householdId));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Lesen für die Admin-Seiten
// ---------------------------------------------------------------------------
export type ResponseState = "keine" | "teilweise" | "vollständig" | "nicht nötig";

export const RESPONSE_STATE_LABELS: Record<ResponseState, string> = {
  keine: "Noch keine Antwort",
  teilweise: "Teilweise beantwortet",
  vollständig: "Beantwortet",
  "nicht nötig": "Keine Zusage nötig",
};

export type HouseholdListItem = {
  id: number;
  displayName: string;
  guestNames: string[];
  guestCount: number;
  canPost: boolean;
  canUpload: boolean;
  codeHint: string | null;
  eventTitles: string[];
  state: ResponseState;
  accepted: number;
  declined: number;
};

/** Reine Zustandsberechnung (testbar): offene/beantwortete Kombinationen Person × Programmpunkt. */
export function responseState(expected: number, answered: number): ResponseState {
  if (expected === 0) return "nicht nötig";
  if (answered === 0) return "keine";
  return answered >= expected ? "vollständig" : "teilweise";
}

export async function listHouseholds(db: DbOrTx): Promise<HouseholdListItem[]> {
  const hh = await db
    .select({
      id: households.id,
      displayName: households.displayName,
      canPost: households.canPost,
      canUpload: households.canUpload,
      codeHint: households.codeHint,
    })
    .from(households)
    .orderBy(asc(households.displayName), asc(households.id));
  const guestRows = await db
    .select({ id: guests.id, householdId: guests.householdId, firstName: guests.firstName, lastName: guests.lastName })
    .from(guests)
    .orderBy(asc(guests.sortOrder), asc(guests.id));
  const inv = await db
    .select({ householdId: householdEvents.householdId, eventId: events.id, title: events.title, rsvpEnabled: events.rsvpEnabled })
    .from(householdEvents)
    .innerJoin(events, eq(events.id, householdEvents.eventId))
    .orderBy(asc(events.sortOrder), asc(events.startsAt));
  const answers = await db
    .select({ guestId: rsvps.guestId, eventId: rsvps.eventId, status: rsvps.status })
    .from(rsvps);

  const guestsBy = new Map<number, typeof guestRows>();
  for (const g of guestRows) guestsBy.set(g.householdId, [...(guestsBy.get(g.householdId) ?? []), g]);
  const invBy = new Map<number, typeof inv>();
  for (const i of inv) invBy.set(i.householdId, [...(invBy.get(i.householdId) ?? []), i]);
  const answerKey = new Map(answers.map((a) => [`${a.guestId}:${a.eventId}`, a.status]));

  return hh.map((h) => {
    const gs = guestsBy.get(h.id) ?? [];
    const evs = invBy.get(h.id) ?? [];
    const rsvpEvents = evs.filter((e) => e.rsvpEnabled);
    let answered = 0;
    let accepted = 0;
    let declined = 0;
    for (const g of gs) {
      for (const e of rsvpEvents) {
        const s = answerKey.get(`${g.id}:${e.eventId}`);
        if (s === "zugesagt") accepted++;
        if (s === "abgesagt") declined++;
        if (s === "zugesagt" || s === "abgesagt") answered++;
      }
    }
    // Eingeladene Haushalte ohne Personen gelten als offen, bis sie antworten (wie die Statistik).
    const expected = rsvpEvents.length === 0 ? 0 : Math.max(gs.length * rsvpEvents.length, 1);
    return {
      ...h,
      guestNames: gs.map((g) => [g.firstName, g.lastName].filter(Boolean).join(" ")),
      guestCount: gs.length,
      eventTitles: evs.map((e) => e.title),
      state: responseState(expected, answered),
      accepted,
      declined,
    };
  });
}

/** Suche + Filter (rein, testbar). */
export function filterHouseholds(items: HouseholdListItem[], query: string, state: ResponseState | "alle"): HouseholdListItem[] {
  const q = query.trim().toLocaleLowerCase("de-DE");
  return items.filter((h) => {
    if (state !== "alle" && h.state !== state) return false;
    if (!q) return true;
    return [h.displayName, ...h.guestNames].some((n) => n.toLocaleLowerCase("de-DE").includes(q));
  });
}

export type HouseholdDetail = {
  id: number;
  displayName: string;
  notes: string | null;
  canPost: boolean;
  canUpload: boolean;
  maxCompanions: number;
  childrenAllowed: boolean;
  version: number;
  code: string | null;
  eventIds: number[];
  submittedAt: string | null;
  guests: {
    id: number;
    firstName: string;
    lastName: string;
    isChild: boolean;
    isCompanion: boolean;
    addedByHousehold: boolean;
    diet: Diet;
  }[];
};

export async function loadHouseholdDetail(db: DbOrTx, id: number): Promise<HouseholdDetail | null> {
  const h = await db.select().from(households).where(eq(households.id, id)).get();
  if (!h) return null;
  const gs = await db
    .select({
      id: guests.id,
      firstName: guests.firstName,
      lastName: guests.lastName,
      isChild: guests.isChild,
      isCompanion: guests.isCompanion,
      addedByHousehold: guests.addedByHousehold,
      diet: guests.diet,
    })
    .from(guests)
    .where(eq(guests.householdId, id))
    .orderBy(asc(guests.sortOrder), asc(guests.id));
  const inv = await db.select({ eventId: householdEvents.eventId }).from(householdEvents).where(eq(householdEvents.householdId, id));
  const resp = await db
    .select({ submittedAt: householdResponses.submittedAt })
    .from(householdResponses)
    .where(eq(householdResponses.householdId, id))
    .get();
  return {
    id: h.id,
    displayName: h.displayName,
    notes: h.notes,
    canPost: h.canPost,
    canUpload: h.canUpload,
    maxCompanions: h.maxCompanions,
    childrenAllowed: h.childrenAllowed,
    version: h.version,
    code: revealCode(h.encryptedCode, h.id),
    eventIds: inv.map((i) => i.eventId),
    submittedAt: resp?.submittedAt ?? null,
    guests: gs,
  };
}

export type CodeListItem = { id: number; displayName: string; code: string | null; guestNames: string[] };

/** Für Codes-Seite und Druckbogen (optional nur ausgewählte IDs). */
export async function listCodes(db: DbOrTx, ids?: number[]): Promise<CodeListItem[]> {
  const base = db
    .select({ id: households.id, displayName: households.displayName, encryptedCode: households.encryptedCode })
    .from(households);
  const rows = await (ids && ids.length > 0 ? base.where(inArray(households.id, ids)) : base).orderBy(
    asc(households.displayName),
    asc(households.id),
  );
  const gs =
    rows.length === 0
      ? []
      : await db
          .select({ householdId: guests.householdId, firstName: guests.firstName, lastName: guests.lastName })
          .from(guests)
          .where(inArray(guests.householdId, rows.map((r) => r.id)))
          .orderBy(asc(guests.sortOrder), asc(guests.id));
  return rows.map((r) => ({
    id: r.id,
    displayName: r.displayName,
    code: revealCode(r.encryptedCode, r.id),
    guestNames: gs.filter((g) => g.householdId === r.id).map((g) => [g.firstName, g.lastName].filter(Boolean).join(" ")),
  }));
}
