/** Zeitumrechnung, Reihenfolge, Einstellungen speichern. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { settings } from "@/db/schema";
import { reorder } from "@/lib/admin/events";
import { saveSettings } from "@/lib/admin/settings";
import { isoToZonedLocal, toZonedOffsetIso, zonedLocalToDate } from "@/lib/datetime";
import type { Db } from "@/lib/dal-core";
import { createTestDb } from "./helpers/test-db";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());

describe("Zeit (Europe/Berlin)", () => {
  it("rechnet Sommer- und Winterzeit korrekt", () => {
    expect(zonedLocalToDate("2027-09-18T14:00")!.toISOString()).toBe("2027-09-18T12:00:00.000Z");
    expect(zonedLocalToDate("2027-01-10T14:00")!.toISOString()).toBe("2027-01-10T13:00:00.000Z");
    expect(isoToZonedLocal("2027-09-18T12:00:00.000Z")).toBe("2027-09-18T14:00");
    expect(toZonedOffsetIso(new Date("2027-09-18T12:00:00.000Z"))).toBe("2027-09-18T14:00:00+02:00");
    expect(zonedLocalToDate("18.09.2027")).toBeNull();
    expect(zonedLocalToDate("2027-13-01T10:00")).toBeNull();
    expect(isoToZonedLocal(null)).toBe("");
  });
});

describe("Reihenfolge", () => {
  it("verschiebt um eine Position, Ränder bleiben", () => {
    expect(reorder([1, 2, 3], 2, "up")).toEqual([2, 1, 3]);
    expect(reorder([1, 2, 3], 2, "down")).toEqual([1, 3, 2]);
    expect(reorder([1, 2, 3], 1, "up")).toEqual([1, 2, 3]);
    expect(reorder([1, 2, 3], 9, "up")).toEqual([1, 2, 3]);
  });
});

describe("Einstellungen speichern", () => {
  it("validiert Felder und fachliche Abhängigkeiten, speichert nur bei Erfolg", async () => {
    const bad = await saveSettings(db, { contact_email: "keine-mail", partner_1_name: "Vivi" });
    expect(bad.ok).toBe(false);
    expect(await db.select().from(settings)).toHaveLength(0);

    const late = await saveSettings(db, { rsvp_deadline: "2028-01-01T00:00:00+01:00" });
    expect(late).toMatchObject({ ok: false, problems: ["Die Zusage-Frist liegt nach dem Hochzeitsdatum."] });

    const good = await saveSettings(db, { partner_1_name: " Vivi ", public_url: "", unbekannt: "x" });
    expect(good).toMatchObject({ ok: true });
    expect((await db.select().from(settings).where(eq(settings.key, "partner_1_name")).get())!.value).toBe("Vivi");
    expect(await db.select().from(settings).where(eq(settings.key, "unbekannt"))).toHaveLength(0);
    expect((await saveSettings(db, { public_url: "javascript:alert(1)" })).ok).toBe(false);
  });
});
