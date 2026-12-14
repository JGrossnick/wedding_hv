/** Programmpunkte verwalten (nur Admin). DB-gebunden ohne Request. */
import "server-only";
import { asc, eq } from "drizzle-orm";
import { events } from "@/db/schema";
import type { Db, DbOrTx } from "@/lib/dal-core";

export type EventInput = {
  title: string;
  startsAt: string;
  endsAt: string | null;
  locationName: string | null;
  address: string | null;
  description: string | null;
  rsvpEnabled: boolean;
};

export type AdminEvent = EventInput & { id: number; sortOrder: number };

export async function listEvents(db: DbOrTx): Promise<AdminEvent[]> {
  return db
    .select({
      id: events.id,
      title: events.title,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      locationName: events.locationName,
      address: events.address,
      description: events.description,
      rsvpEnabled: events.rsvpEnabled,
      sortOrder: events.sortOrder,
    })
    .from(events)
    .orderBy(asc(events.sortOrder), asc(events.startsAt), asc(events.id));
}

export async function createEvent(db: DbOrTx, input: EventInput): Promise<number> {
  const all = await listEvents(db);
  const sortOrder = all.length === 0 ? 10 : Math.max(...all.map((e) => e.sortOrder)) + 10;
  const [row] = await db.insert(events).values({ ...input, sortOrder }).returning({ id: events.id });
  return row.id;
}

export async function updateEvent(db: DbOrTx, id: number, input: EventInput): Promise<boolean> {
  const res = await db.update(events).set(input).where(eq(events.id, id)).returning({ id: events.id });
  return res.length === 1;
}

/** Löscht den Programmpunkt inkl. Einladungen und Zusagen (Cascade). */
export async function deleteEvent(db: DbOrTx, id: number): Promise<boolean> {
  const res = await db.delete(events).where(eq(events.id, id)).returning({ id: events.id });
  return res.length === 1;
}

/** Neue Reihenfolge nach Verschieben (rein, testbar): IDs in Anzeige-Reihenfolge. */
export function reorder(ids: number[], id: number, direction: "up" | "down"): number[] {
  const index = ids.indexOf(id);
  if (index < 0) return ids;
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= ids.length) return ids;
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Verschiebt einen Punkt um eine Position und schreibt die Reihenfolge neu (10, 20, 30 …). */
export async function moveEvent(db: Db, id: number, direction: "up" | "down"): Promise<void> {
  await db.transaction(async (tx) => {
    const ids = (await listEvents(tx)).map((e) => e.id);
    const next = reorder(ids, id, direction);
    for (const [i, eventId] of next.entries()) {
      await tx.update(events).set({ sortOrder: (i + 1) * 10 }).where(eq(events.id, eventId));
    }
  });
}
