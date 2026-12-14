/**
 * Foto-Upload (Logik-Regel 5 + 7, SECURITY.md §10): Recht, Magic Bytes, Speichergrenze,
 * Neucodierung ohne EXIF/GPS, Moderationsstatus, Löschen nur eigener Fotos, lokaler Speicher.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admins, households, photos, settings } from "@/db/schema";
import { resolveSettings } from "@/db/settings-keys";
import type { AdminViewer, Db, GuestViewer } from "@/lib/dal-core";
import { createLocalStorage, isSafePathname, type PhotoStorage } from "@/lib/storage";
import { FULL_MAX_EDGE, detectImageKind, processImage } from "@/lib/uploads/image";
import { deletePhotos, exceedsStorageLimit, listOwnPhotos, reviewPhotos, uploadPhoto, usedPhotoBytes } from "@/lib/uploads/service";
import { createTestDb } from "./helpers/test-db";

let db: Db;
let cleanup: () => void;
let dir: string;
let storage: PhotoStorage;
let uploader: GuestViewer, other: GuestViewer, noRight: GuestViewer, admin: AdminViewer;
let jpegWithGps: Buffer;
const defaults = resolveSettings([]).settings;

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  return Buffer.from(await new Response(stream).arrayBuffer());
}

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Db;
  cleanup = t.cleanup;
  dir = mkdtempSync(path.join(tmpdir(), "wedding-blob-"));
  storage = createLocalStorage(dir);
  const mk = async (name: string, canUpload: boolean): Promise<GuestViewer> => {
    const [h] = await db.insert(households).values({ displayName: name, codeHash: `h-${name}`, canUpload }).returning({ id: households.id });
    return { kind: "guest", sessionId: "s", householdId: h.id, householdName: name, canPost: false, canUpload };
  };
  uploader = await mk("Uploader", true);
  other = await mk("Andere", true);
  noRight = await mk("Ohne Recht", false);
  const [a] = await db.insert(admins).values({ name: "Admin", passwordHash: "x" }).returning({ id: admins.id });
  admin = { kind: "admin", sessionId: "s", adminId: a.id, displayName: "Admin" };

  jpegWithGps = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: { r: 200, g: 120, b: 140 } } })
    .jpeg()
    .withExif({
      IFD0: { Copyright: "Geheim", Artist: "Kamera-Besitzer" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "52/1 31/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "13/1 24/1 0/1" },
    })
    .toBuffer();
});
afterAll(() => {
  cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe("Bildprüfung", () => {
  it("erkennt Formate nur an Magic Bytes", async () => {
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#fff" } }).png().toBuffer();
    const webp = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#fff" } }).webp().toBuffer();
    expect(detectImageKind(jpegWithGps)).toBe("jpeg");
    expect(detectImageKind(png)).toBe("png");
    expect(detectImageKind(webp)).toBe("webp");
    expect(detectImageKind(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(detectImageKind(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(detectImageKind(Buffer.from([0xff, 0xd8]))).toBeNull();
  });

  it("codiert neu: WebP, lange Kante 1600 px, Vorschau 480 px, EXIF/GPS entfernt", async () => {
    const before = await sharp(jpegWithGps).metadata();
    expect(before.exif).toBeDefined();
    const out = await processImage(jpegWithGps);
    const meta = await sharp(out.full).metadata();
    expect(meta.format).toBe("webp");
    expect(Math.max(meta.width!, meta.height!)).toBe(FULL_MAX_EDGE);
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(out.full.includes(Buffer.from("Geheim"))).toBe(false);
    const thumb = await sharp(out.thumb).metadata();
    expect(Math.max(thumb.width!, thumb.height!)).toBe(480);
    expect(thumb.exif).toBeUndefined();
  });

  it("Speichergrenze", () => {
    expect(exceedsStorageLimit(900, 100, 1000)).toBe(false);
    expect(exceedsStorageLimit(901, 100, 1000)).toBe(true);
  });
});

describe("Upload", () => {
  it("Gast ohne can_upload → verboten", async () => {
    const res = await uploadPhoto(db, storage, { viewer: noRight, data: jpegWithGps, settings: defaults });
    expect(res).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("falsche Magic Bytes → abgelehnt (auch mit Bild-Endung)", async () => {
    const res = await uploadPhoto(db, storage, { viewer: uploader, data: Buffer.from("GIF89a nope nope nope"), settings: defaults });
    expect(res).toMatchObject({ ok: false, code: "type" });
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
    expect(await uploadPhoto(db, storage, { viewer: uploader, data: broken, settings: defaults })).toMatchObject({ ok: false, code: "decode" });
  });

  it("über der Speicher-Obergrenze → freundlich abgelehnt", async () => {
    const res = await uploadPhoto(db, storage, {
      viewer: uploader,
      data: jpegWithGps,
      settings: { ...defaults, photo_storage_limit_bytes: 1000 },
    });
    expect(res).toMatchObject({ ok: false, code: "storageFull" });
    expect(res.ok ? "" : res.message).toContain("Speicherplatz");
  });

  it("zu große Datei → abgelehnt", async () => {
    const res = await uploadPhoto(db, storage, { viewer: uploader, data: jpegWithGps, settings: { ...defaults, upload_max_bytes: 1000 } });
    expect(res).toMatchObject({ ok: false, code: "tooLarge" });
  });

  it("Gast-Upload ausstehend, Admin-Upload freigegeben; Dateien liegen im Speicher", async () => {
    const g = await uploadPhoto(db, storage, { viewer: uploader, data: jpegWithGps, caption: " Tanz ", settings: defaults });
    expect(g).toMatchObject({ ok: true, status: "ausstehend" });
    const a = await uploadPhoto(db, storage, { viewer: admin, data: jpegWithGps, settings: defaults });
    expect(a).toMatchObject({ ok: true, status: "freigegeben" });
    if (!g.ok) return;
    const row = await db.select().from(photos).where(eq(photos.id, g.id)).get();
    expect(row).toMatchObject({ caption: "Tanz", contentType: "image/webp", uploaderHouseholdId: uploader.householdId });
    expect(isSafePathname(row!.blobPathname)).toBe(true);
    const stored = await storage.get(row!.blobPathname);
    const bytes = await readAll(stored!.stream);
    expect((await sharp(bytes).metadata()).exif).toBeUndefined();
    expect(await usedPhotoBytes(db)).toBeGreaterThan(0);
    expect((await listOwnPhotos(db, uploader.householdId)).map((p) => p.id)).toContain(g.id);

    // ohne Freigabepflicht sind Gast-Fotos sofort sichtbar
    const free = await uploadPhoto(db, storage, { viewer: uploader, data: jpegWithGps, settings: { ...defaults, photos_require_approval: false } });
    expect(free).toMatchObject({ ok: true, status: "freigegeben" });
  });

  it("Uploads aus, wenn ausgeschaltet (Gäste)", async () => {
    const res = await uploadPhoto(db, storage, { viewer: uploader, data: jpegWithGps, settings: { ...defaults, photo_uploads_enabled: false } });
    expect(res).toMatchObject({ ok: false, code: "disabled" });
  });
});

describe("Löschen und Moderation", () => {
  it("Gast löscht nur eigene Fotos (inkl. Dateien); Admin alle; Paarfoto-Verweis wird entfernt", async () => {
    const mine = await uploadPhoto(db, storage, { viewer: uploader, data: jpegWithGps, settings: defaults });
    if (!mine.ok) throw new Error("setup");
    const row = await db.select().from(photos).where(eq(photos.id, mine.id)).get();

    expect(await deletePhotos(db, storage, other, [mine.id])).toBe(0);
    expect(await storage.get(row!.blobPathname)).not.toBeNull();

    expect(await reviewPhotos(db, admin.adminId, [mine.id], "freigegeben")).toBe(1);
    await db.insert(settings).values({ key: "hero_photo_id", value: String(mine.id) });

    expect(await deletePhotos(db, storage, uploader, [mine.id])).toBe(1);
    expect(await storage.get(row!.blobPathname)).toBeNull();
    expect(await storage.get(row!.thumbPathname!)).toBeNull();
    expect(await db.select().from(settings).where(eq(settings.key, "hero_photo_id"))).toHaveLength(0);

    const theirs = await uploadPhoto(db, storage, { viewer: other, data: jpegWithGps, settings: defaults });
    if (!theirs.ok) throw new Error("setup");
    expect(await deletePhotos(db, storage, admin, [theirs.id])).toBe(1);
  });
});

describe("Lokaler Speicher", () => {
  it("lehnt unsichere Pfade ab", async () => {
    expect(isSafePathname("photos/../../etc/passwd")).toBe(false);
    expect(isSafePathname("photos/abc.webp")).toBe(false);
    expect(isSafePathname("photos/0123abcd-ef.webp")).toBe(true);
    await expect(storage.put("../x.webp", Buffer.from("x"), "image/webp")).rejects.toThrow();
  });
});
