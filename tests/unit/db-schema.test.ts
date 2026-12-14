import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { events, guests, households, posts, rsvps, sessions } from "@/db/schema";
import { createTestDb, type TestDb } from "./helpers/test-db";

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>["client"];
let cleanup: () => void;

beforeAll(async () => {
  ({ db, client, cleanup } = await createTestDb());
});
afterAll(() => cleanup?.());

/** drizzle verpackt SQLite-Fehler; die Ursache steht in `cause`. */
async function constraintError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    const e = err as Error & { cause?: Error };
    return `${e.message} ${e.cause?.message ?? ""}`;
  }
  throw new Error("erwarteter Constraint-Fehler blieb aus");
}

describe("Datenbankschema", () => {
  it("erzwingt Foreign Keys (libSQL-Default)", async () => {
    const rows = await client.execute("PRAGMA foreign_keys");
    expect(rows.rows[0]?.foreign_keys).toBe(1);
    expect(await constraintError(db.insert(guests).values({ householdId: 9999, firstName: "X" }))).toMatch(
      /FOREIGN KEY/,
    );
  });

  it("löscht Gäste und Zusagen beim Löschen eines Haushalts mit", async () => {
    const [h] = await db.insert(households).values({ displayName: "Weg", codeHash: "h-weg" }).returning();
    const [g] = await db.insert(guests).values({ householdId: h.id, firstName: "Gast" }).returning();
    const [e] = await db.insert(events).values({ title: "E", startsAt: "2027-09-18T12:00:00.000Z" }).returning();
    await db.insert(rsvps).values({ guestId: g.id, eventId: e.id, status: "zugesagt" });
    await db.delete(households).where(eq(households.id, h.id));
    expect(await db.select().from(guests).where(eq(guests.householdId, h.id))).toHaveLength(0);
    expect(await db.select().from(rsvps).where(eq(rsvps.guestId, g.id))).toHaveLength(0);
  });

  it("prüft Aufzählungen und Wertebereiche per CHECK", async () => {
    const [h] = await db.insert(households).values({ displayName: "Check", codeHash: "h-check" }).returning();
    expect(
      await constraintError(
        db.insert(guests).values({ householdId: h.id, firstName: "X", diet: "fleisch" as "standard" }),
      ),
    ).toMatch(/guests_diet_valid/);
    expect(await constraintError(db.insert(guests).values({ householdId: h.id, firstName: "  " }))).toMatch(
      /guests_first_name_not_empty/,
    );
    expect(
      await constraintError(db.insert(households).values({ displayName: "Y", codeHash: "h-y", maxCompanions: -1 })),
    ).toMatch(/households_max_companions_range/);
    expect(
      await constraintError(db.insert(households).values({ displayName: "Z", codeHash: "h-check" })),
    ).toMatch(/UNIQUE/);
  });

  it("verlangt konsistente Sitzungen und Blog-Autoren", async () => {
    const [h] = await db.insert(households).values({ displayName: "Sess", codeHash: "h-sess" }).returning();
    expect(
      await constraintError(
        db.insert(sessions).values({ id: "s1", subjectKind: "admin", householdId: h.id, expiresAt: "2030-01-01T00:00:00.000Z" }),
      ),
    ).toMatch(/sessions_subject_consistent/);
    await db
      .insert(sessions)
      .values({ id: "s2", subjectKind: "household", householdId: h.id, expiresAt: "2030-01-01T00:00:00.000Z" });

    expect(
      await constraintError(db.insert(posts).values({ title: "T", slug: "Großes Ü", authorKind: "admin" })),
    ).toMatch(/posts_slug_format/);
    expect(
      await constraintError(
        db.insert(posts).values({ title: "T", slug: "ok", authorKind: "admin", status: "veröffentlicht" }),
      ),
    ).toMatch(/posts_published_has_date/);
  });

  it("setzt ISO-Zeitstempel in UTC als Default", async () => {
    const [h] = await db.insert(households).values({ displayName: "Zeit", codeHash: "h-zeit" }).returning();
    expect(h.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(h.version).toBe(1);
  });
});
