/**
 * HEIC-Fotos (iPhone) müssen auch dann klappen, wenn der Browser sie nicht selbst umwandelt
 * (Chrome/Android/Windows schicken die Originaldatei). sharp kann HEIC (HEVC) nicht dekodieren,
 * deshalb dekodiert der Server sie vorher.
 * Testbild: tests/fixtures/beispiel.heic (Beispielbild aus dem libheif-Projekt).
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ImageRejectedError, detectImageKind, processImage } from "@/lib/uploads/image";

const heic = fs.readFileSync(path.join(__dirname, "../fixtures/beispiel.heic"));

describe("HEIC-Upload", () => {
  it("wird erkannt, dekodiert und als WebP ohne Metadaten gespeichert", async () => {
    expect(detectImageKind(heic)).toBe("heic");
    const out = await processImage(heic);
    expect(out.width).toBe(1280);
    expect(out.height).toBe(854);
    const meta = await sharp(out.full).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect((await sharp(out.thumb).metadata()).width).toBeLessThanOrEqual(480);
  });

  it("kaputte HEIC-Datei → freundlicher Fehler statt Absturz", async () => {
    const broken = Buffer.concat([heic.subarray(0, 64), Buffer.alloc(2000, 7)]);
    await expect(processImage(broken)).rejects.toBeInstanceOf(ImageRejectedError);
  });
});
