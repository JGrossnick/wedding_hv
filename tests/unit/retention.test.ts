import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { count } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import {
  admins,
  auditLog,
  events,
  guests,
  householdEvents,
  householdResponses,
  households,
  pages,
  photos,
  posts,
  rsvps,
  sessions,
  settings,
} from "@/db/schema";
import {
  addMonthsClamped,
  computeRetentionDeadlines,
  retentionStatus,
  startOfDayIn,
} from "@/lib/retention/deadlines";
import { listPhotoBlobPathnames, purgeMediaData, purgePlanningData } from "@/lib/retention/purge";
import { createTestDb, type TestDb } from "./helpers/test-db";

describe("Stichtage", () => {
  it("Standardfall: 18.09.2027 → 18.12.2027 und 18.09.2028, fällig ab 00:00 Ortszeit", () => {
    const d = computeRetentionDeadlines("2027-09-18T14:00:00+02:00");
    expect(d.weddingDate).toBe("2027-09-18");
    expect(d.planning.date).toBe("2027-12-18");
    expect(d.media.date).toBe("2028-09-18");
    expect(d.planning.dueAt.toISOString()).toBe("2027-12-17T23:00:00.000Z"); // MEZ
    expect(d.media.dueAt.toISOString()).toBe("2028-09-17T22:00:00.000Z"); // MESZ
  });

  it("Monatsende wird gekürzt", () => {
    expect(addMonthsClamped({ year: 2027, month: 5, day: 31 }, 3)).toEqual({ year: 2027, month: 8, day: 31 });
    expect(addMonthsClamped({ year: 2027, month: 8, day: 31 }, 3)).toEqual({ year: 2027, month: 11, day: 30 });
    expect(computeRetentionDeadlines("2027-11-30T12:00:00+01:00").planning.date).toBe("2028-02-29"); // Schaltjahr
    expect(computeRetentionDeadlines("2028-11-30T12:00:00+01:00").planning.date).toBe("2029-02-28");
    expect(computeRetentionDeadlines("2028-02-29T12:00:00+01:00").media.date).toBe("2029-02-28");
    expect(computeRetentionDeadlines("2027-10-31T12:00:00+01:00").planning.date).toBe("2028-01-31"); // Jahreswechsel
  });

  it("rechnet mit dem Ortsdatum, nicht mit UTC", () => {
    // 00:30 Uhr in Berlin = noch Vortag in UTC
    expect(computeRetentionDeadlines("2027-09-18T00:30:00+02:00").weddingDate).toBe("2027-09-18");
    expect(computeRetentionDeadlines("2027-09-17T22:30:00Z").weddingDate).toBe("2027-09-18");
    expect(computeRetentionDeadlines("2027-09-17T22:30:00Z", "UTC").weddingDate).toBe("2027-09-17");
  });

  it("Mitternacht am Tag der Zeitumstellung", () => {
    expect(startOfDayIn({ year: 2028, month: 3, day: 26 }, "Europe/Berlin").toISOString()).toBe("2028-03-25T23:00:00.000Z");
    expect(startOfDayIn({ year: 2028, month: 10, day: 29 }, "Europe/Berlin").toISOString()).toBe("2028-10-28T22:00:00.000Z");
  });

  it("Status: fällig ab Stichtag, sonst Tage bis dahin", () => {
    const { planning } = computeRetentionDeadlines("2027-09-18T14:00:00+02:00");
    expect(retentionStatus(planning, new Date("2027-12-17T22:59:59Z"))).toMatchObject({ due: false, daysUntilDue: 1 });
    expect(retentionStatus(planning, new Date("2027-12-17T23:00:00Z"))).toMatchObject({ due: true, daysUntilDue: 0 });
    expect(retentionStatus(planning, new Date("2027-12-08T23:00:00Z")).daysUntilDue).toBe(9);
  });

  it("ungültiges Datum wirft", () => {
    expect(() => computeRetentionDeadlines("kein Datum")).toThrow(RangeError);
  });
});

describe("Lösch-Funktionen", () => {
  let db: TestDb;
  let cleanup: () => void;

  beforeEach(async () => {
    ({ db, cleanup } = await createTestDb());
    const [admin] = await db.insert(admins).values({ name: "Hannes", passwordHash: "x" }).returning({ id: admins.id });
    const [event] = await db.insert(events).values({ title: "Feier", startsAt: "2027-09-18T12:00:00.000Z" }).returning({ id: events.id });
    const [h] = await db.insert(households).values({ displayName: "Familie", codeHash: "h1" }).returning({ id: households.id });
    await db.insert(householdEvents).values({ householdId: h.id, eventId: event.id });
    const [g] = await db
      .insert(guests)
      .values({ householdId: h.id, firstName: "Gerda", diet: "vegan", allergies: "Nüsse" })
      .returning({ id: guests.id });
    await db.insert(rsvps).values({ guestId: g.id, eventId: event.id, status: "zugesagt" });
    await db.insert(householdResponses).values({ householdId: h.id, message: "Hallo", allergyConsentAt: "2027-01-01T00:00:00.000Z" });
    await db.insert(sessions).values([
      { id: "s-gast", subjectKind: "household", householdId: h.id, expiresAt: "2099-01-01T00:00:00.000Z" },
      { id: "s-admin", subjectKind: "admin", adminId: admin.id, expiresAt: "2099-01-01T00:00:00.000Z" },
    ]);
    await db.insert(pages).values({ slug: "home", title: "Willkommen" });
    await db.insert(settings).values([
      { key: "site_title", value: "Hochzeit" },
      { key: "hero_photo_id", value: "1" },
    ]);
    const [photo] = await db
      .insert(photos)
      .values([
        { blobPathname: "photos/aaaaaaaa.webp", thumbPathname: "photos/aaaaaaaa-thumb.webp", bytes: 1, contentType: "image/webp", uploaderKind: "household", uploaderHouseholdId: h.id },
        { blobPathname: "photos/bbbbbbbb.webp", bytes: 1, contentType: "image/webp", uploaderKind: "admin", uploaderAdminId: admin.id },
      ])
      .returning({ id: photos.id });
    await db.insert(posts).values([
      { title: "Gast-Artikel", slug: "gast", authorKind: "household", authorHouseholdId: h.id, coverPhotoId: photo.id },
      { title: "Admin-Artikel", slug: "admin", authorKind: "admin", authorAdminId: admin.id },
    ]);
    await db.insert(auditLog).values({ actor: `admin:${admin.id}`, action: "admin.login" });
  });

  afterEach(() => cleanup?.());

  const n = async (table: SQLiteTable) =>
    (await db.select({ n: count() }).from(table))[0].n;

  it("(a) Planungsdaten: Haushalte, Personen, Zusagen, Antworten und Gast-Sitzungen weg – Rest bleibt", async () => {
    const result = await purgePlanningData(db);
    expect(result).toEqual({ households: 1, guests: 1, rsvps: 1, sessions: 1 });
    for (const t of [households, guests, rsvps, householdResponses, householdEvents]) expect(await n(t)).toBe(0);
    const remainingSessions = await db.select({ id: sessions.id }).from(sessions);
    expect(remainingSessions).toEqual([{ id: "s-admin" }]);
    // bleibt
    expect(await n(admins)).toBe(1);
    expect(await n(events)).toBe(1);
    expect(await n(pages)).toBe(1);
    expect(await n(settings)).toBe(2);
    expect(await n(photos)).toBe(2);
    expect(await n(posts)).toBe(2);
    expect(await n(auditLog)).toBe(1);
    // Beiträge/Fotos von Gästen verlieren nur den Verweis auf den Haushalt
    const [gastPost] = await db.select({ h: posts.authorHouseholdId }).from(posts).limit(1);
    expect(gastPost.h).toBeNull();
  });

  it("(b) Fotos & Blog: erst Dateien, dann DB; Admins/Seiten/Einstellungen/Gäste bleiben", async () => {
    expect((await listPhotoBlobPathnames(db)).sort()).toEqual([
      "photos/aaaaaaaa-thumb.webp",
      "photos/aaaaaaaa.webp",
      "photos/bbbbbbbb.webp",
    ]);
    const deleteBlobs = vi.fn(async (paths: string[]) => {
      expect(paths).toHaveLength(3);
      // Zum Zeitpunkt der Dateilöschung ist die DB noch unverändert
      expect(await n(photos)).toBe(2);
    });
    const result = await purgeMediaData(db, deleteBlobs);
    expect(result).toEqual({ photos: 2, posts: 2, blobs: 3 });
    expect(deleteBlobs).toHaveBeenCalledTimes(1);
    expect(deleteBlobs.mock.calls[0][0]).toHaveLength(3);
    expect(await n(photos)).toBe(0);
    expect(await n(posts)).toBe(0);
    expect(await n(households)).toBe(1);
    expect(await n(guests)).toBe(1);
    expect(await n(admins)).toBe(1);
    expect(await n(pages)).toBe(1);
    expect(await n(settings)).toBe(2);
    const hero = await db.select({ value: settings.value }).from(settings).all();
    expect(hero.map((s) => s.value).sort()).toEqual(["0", "Hochzeit"]);
  });

  it("(b) scheitert die Dateilöschung, bleibt die Datenbank unverändert", async () => {
    await expect(purgeMediaData(db, async () => Promise.reject(new Error("blob down")))).rejects.toThrow("blob down");
    expect(await n(photos)).toBe(2);
    expect(await n(posts)).toBe(2);
  });
});
