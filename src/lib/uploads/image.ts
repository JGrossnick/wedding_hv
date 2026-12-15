/**
 * Bildprüfung und Neucodierung für Foto-Uploads (SECURITY.md §10).
 *
 * - Typ nur über Magic Bytes (nie Dateiname/`file.type`).
 * - sharp mit Pixel-Obergrenze (Dekompressionsbombe), EXIF-Ausrichtung anwenden,
 *   verkleinern, als WebP neu codieren. `withMetadata()`/`keepMetadata()` werden NIE
 *   aufgerufen → EXIF inkl. GPS, Kamera-Seriennummern usw. sind danach weg.
 */
import sharp, { type Metadata } from "sharp";

export type ImageKind = "jpeg" | "png" | "webp" | "heic";

/** Hauptbild: längste Kante (px). */
export const FULL_MAX_EDGE = 1600;
/** Vorschaubild: längste Kante (px). */
export const THUMB_MAX_EDGE = 480;
/** Höchstens 50 Megapixel dekodieren. */
export const MAX_INPUT_PIXELS = 50_000_000;
/**
 * Harte Obergrenze pro Upload-Request (Bytes). Server-Action-Limit ist 4 MB
 * (next.config.ts), Vercel-Functions ca. 4,5 MB – der Browser verkleinert vorher.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024 - 64 * 1024;

const ascii = (buf: Uint8Array, start: number, end: number) => String.fromCharCode(...buf.subarray(start, end));

/** Erkennt das Bildformat an den ersten Bytes. Unbekannt → null. */
export function detectImageKind(buf: Uint8Array): ImageKind | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a) return "png";
  if (ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 12) === "WEBP") return "webp";
  if (ascii(buf, 4, 8) === "ftyp" && ["heic", "heix", "mif1", "msf1", "heim", "heis"].includes(ascii(buf, 8, 12))) return "heic";
  return null;
}

const SHARP_FORMATS = new Set(["jpeg", "png", "webp", "heif", "raw"]);

type SharpSource = { input: Buffer; options: { raw?: { width: number; height: number; channels: 4 } } };

/**
 * Dekodiert das erste (Haupt-)Bild einer HEIC-Datei zu RGBA-Rohpixeln (libheif als WebAssembly,
 * erst bei Bedarf geladen). Die Größe wird VOR dem Dekodieren geprüft (Dekompressionsbombe).
 * Drehung (irot) wendet libheif selbst an; EXIF/GPS gibt es in Rohpixeln nicht.
 */
async function decodeHeic(input: Buffer): Promise<SharpSource> {
  const { default: decode } = await import("heic-decode");
  const images = await decode.all({ buffer: input });
  const first = images[0];
  if (!first) throw new ImageRejectedError("decode");
  if (first.width * first.height > MAX_INPUT_PIXELS) throw new ImageRejectedError("too_large_pixels");
  const { width, height, data } = await first.decode();
  return { input: Buffer.from(data.buffer, data.byteOffset, data.byteLength), options: { raw: { width, height, channels: 4 } } };
}

export class ImageRejectedError extends Error {
  constructor(public readonly reason: "type" | "decode" | "too_large_pixels") {
    super(`image_rejected:${reason}`);
    this.name = "ImageRejectedError";
  }
}

export type ProcessedImage = {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
};

/** Prüft und codiert ein Bild neu (WebP, Hauptbild + Vorschau, ohne Metadaten). */
export async function processImage(input: Buffer, options: { maxEdge?: number; thumbEdge?: number } = {}): Promise<ProcessedImage> {
  const kind = detectImageKind(input);
  if (!kind) throw new ImageRejectedError("type");
  const maxEdge = options.maxEdge ?? FULL_MAX_EDGE;
  const thumbEdge = options.thumbEdge ?? THUMB_MAX_EDGE;

  // HEIC (iPhone): sharp kann HEVC nicht dekodieren → vorher in Rohpixel umwandeln.
  // Chrome/Android/Windows schicken HEIC unverändert, nur Safari wandelt selbst in JPEG um.
  let source: SharpSource;
  try {
    source = kind === "heic" ? await decodeHeic(input) : { input, options: {} };
  } catch (error) {
    if (error instanceof ImageRejectedError) throw error;
    throw new ImageRejectedError("decode");
  }

  let meta: Metadata;
  try {
    meta = await sharp(source.input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", ...source.options }).metadata();
  } catch (error) {
    if (error instanceof Error && /pixel limit/i.test(error.message)) throw new ImageRejectedError("too_large_pixels");
    throw new ImageRejectedError("decode");
  }
  if (!meta.format || !SHARP_FORMATS.has(meta.format)) throw new ImageRejectedError("type");
  if ((meta.width ?? 0) * (meta.height ?? 0) > MAX_INPUT_PIXELS) throw new ImageRejectedError("too_large_pixels");

  const base = () =>
    sharp(source.input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", ...source.options })
      .rotate() // EXIF-Ausrichtung anwenden, bevor die Metadaten wegfallen
      .toColourspace("srgb");
  try {
    const { data: full, info } = await base()
      .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base()
      .resize({ width: thumbEdge, height: thumbEdge, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer();
    return { full, thumb, width: info.width, height: info.height };
  } catch {
    throw new ImageRejectedError("decode");
  }
}
