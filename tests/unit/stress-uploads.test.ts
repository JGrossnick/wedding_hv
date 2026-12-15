/**
 * Stress-/Missbrauchstests Foto-Upload (Logik-Regel 7, SECURITY.md §10): umbenannte Nicht-Bilder,
 * Polyglotte, Dekompressionsbomben, 0 Byte, Speicherlimit exakt, viele parallele Uploads.
 */
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { households, photos } from "@/db/schema";
import { resolveSettings } from "@/db/settings-keys";
import type { Db, GuestViewer } from "@/lib/dal-core";
import { createLocalStorage, type PhotoStorage } from "@/lib/storage";
import { MAX_INPUT_PIXELS, processImage } from "@/lib/uploads/image";
import { UPLOADS_PER_HOUR, uploadPhoto, usedPhotoBytes } from "@/lib/uploads/service";
import { createTestDb } from "./helpers/test-db";

let db: Db;
let cleanup: () => void;
let dir: string;
let storage: PhotoStorage;
let guest: GuestViewer;
let small: Buffer;
const defaults = resolveSettings([]).settings;

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Winzige PNG-Datei, deren Kopf riesige Maße behauptet (Dekompressionsbombe). */
function pngBomb(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // Bittiefe
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(Buffer.alloc(1024))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Echte kleine JPEG-Datei, deren SOF-Kopf auf 65000 × 65000 px geändert wurde. */
async function jpegWithHugeHeader(): Promise<Buffer> {
  const buf = Buffer.from(await sharp({ create: { width: 16, height: 16, channels: 3, background: "#fff" } }).jpeg().toBuffer());
  for (let i = 2; i < buf.length - 9; i++) {
    if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2)) {
      buf.writeUInt16BE(65000, i + 5);
      buf.writeUInt16BE(65000, i + 7);
      return buf;
    }
  }
  throw new Error("kein SOF-Marker");
}

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db as unknown as Db;
  cleanup = t.cleanup;
  dir = mkdtempSync(path.join(tmpdir(), "wedding-blob-stress-"));
  storage = createLocalStorage(dir);
  small = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 10, g: 200, b: 90 } } }).jpeg().toBuffer();
});
afterAll(() => {
  cleanup();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  await db.delete(photos);
  await db.delete(households);
  const [h] = await db.insert(households).values({ displayName: "Uploader", codeHash: "u", canUpload: true }).returning({ id: households.id });
  guest = { kind: "guest", sessionId: "s", householdId: h.id, householdName: "Uploader", canPost: false, canUpload: true };
});

const upload = (data: Buffer, settings = defaults) => uploadPhoto(db, storage, { viewer: guest, data, settings });
const storedFiles = () => readdirSync(path.join(dir, "photos"), { withFileTypes: true }).filter((f) => f.isFile()).length;

describe("Umbenannte Nicht-Bilder und Polyglotte", () => {
  it.each([
    ["HTML als .jpg", Buffer.from("<!doctype html><script>alert(1)</script>")],
    ["SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>')],
    ["PDF", Buffer.from("%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF")],
    ["GIF", Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;")],
    ["ZIP", Buffer.from("PK\x03\x04\x14\x00\x00\x00\x08\x00rest")],
    ["zu kurz", Buffer.from([0xff, 0xd8, 0xff])],
  ])("%s → Typ abgelehnt", async (_name, data) => {
    expect(await upload(data)).toMatchObject({ ok: false, code: "type" });
  });

  it("JPEG-Kopf + HTML (Polyglott) → nicht lesbar, nichts gespeichert", async () => {
    const polyglot = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("<html><script>alert(1)</script></html>".repeat(20))]);
    expect(await upload(polyglot)).toMatchObject({ ok: false, code: "decode" });
    expect(await db.select().from(photos)).toHaveLength(0);
  });

  it("abgeschnittenes JPEG → abgelehnt oder sauber neu codiert, nie ein Absturz", async () => {
    const big = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#c88" } }).jpeg().toBuffer();
    const res = await upload(big.subarray(0, Math.floor(big.length / 2)));
    if (res.ok) expect(res.status).toBe("ausstehend");
    else expect(["decode", "type"]).toContain(res.code);
  });

  it("0-Byte-Datei → „Bitte wähle ein Foto aus“", async () => {
    expect(await upload(Buffer.alloc(0))).toMatchObject({ ok: false, code: "empty" });
  });
});

describe("Dekompressionsbomben (limitInputPixels)", () => {
  it("PNG mit 60.000 × 60.000 px im Kopf (wenige KB) → abgelehnt, ohne zu dekodieren", async () => {
    const bomb = pngBomb(60_000, 60_000);
    expect(bomb.length).toBeLessThan(10_000);
    const started = Date.now();
    expect(await upload(bomb)).toMatchObject({ ok: false, code: "pixels" });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("JPEG mit 65.000 × 65.000 px im Kopf → abgelehnt", async () => {
    expect(await upload(await jpegWithHugeHeader())).toMatchObject({ ok: false, code: "pixels" });
  });

  it("knapp über 50 MP (z. B. 7072 × 7072) → abgelehnt; 50 MP-Grenze greift auch bei processImage direkt", async () => {
    expect(7072 * 7072).toBeGreaterThan(MAX_INPUT_PIXELS);
    await expect(processImage(pngBomb(7072, 7072))).rejects.toMatchObject({ reason: "too_large_pixels" });
  });
});

describe("Speicherlimit (Logik-Regel 7)", () => {
  it("exakt erreichtes Limit: passt genau → erlaubt; 1 Byte weniger → abgelehnt; danach voll", async () => {
    const processed = await processImage(small, { maxEdge: defaults.photo_max_dimension });
    const size = processed.full.length + processed.thumb.length;
    expect(await upload(small, { ...defaults, photo_storage_limit_bytes: size - 1 })).toMatchObject({ ok: false, code: "storageFull" });
    expect(await upload(small, { ...defaults, photo_storage_limit_bytes: size })).toMatchObject({ ok: true });
    expect(await usedPhotoBytes(db)).toBe(size);
    expect(await upload(small, { ...defaults, photo_storage_limit_bytes: size })).toMatchObject({ ok: false, code: "storageFull" });
  });

  it("parallele Uploads überschreiten das Limit nicht (keine verwaisten Dateien)", async () => {
    const processed = await processImage(small, { maxEdge: defaults.photo_max_dimension });
    const size = processed.full.length + processed.thumb.length;
    const filesBefore = storedFiles();
    const limit = size * 2;
    const results = await Promise.all(
      Array.from({ length: 8 }, () => upload(small, { ...defaults, photo_storage_limit_bytes: limit })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.code === "storageFull")).toBe(true);
    expect(await usedPhotoBytes(db)).toBeLessThanOrEqual(limit);
    expect(storedFiles() - filesBefore).toBe(4); // je Foto Hauptbild + Vorschau, keine Waisen
  });
});

describe("Viele parallele Uploads (Rate-Limit 30/h pro Haushalt)", () => {
  it(`${UPLOADS_PER_HOUR.household + 5} gleichzeitige Uploads → höchstens ${UPLOADS_PER_HOUR.household} gespeichert`, async () => {
    const results = await Promise.all(Array.from({ length: UPLOADS_PER_HOUR.household + 5 }, () => upload(small)));
    expect(results.filter((r) => r.ok)).toHaveLength(UPLOADS_PER_HOUR.household);
    expect(results.filter((r) => !r.ok && r.code === "rateLimited")).toHaveLength(5);
    expect(await db.select().from(photos)).toHaveLength(UPLOADS_PER_HOUR.household);
  });
});
