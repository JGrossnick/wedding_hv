/**
 * Verkleinert ein Foto im Browser (Canvas, ohne Zusatzpaket), damit der Upload unter dem
 * Server-Action-Limit bleibt. EXIF-Ausrichtung wird angewendet; Metadaten gehen beim
 * Neuzeichnen ohnehin verloren (der Server codiert trotzdem noch einmal neu).
 */
export const CLIENT_MAX_EDGE = 2048;
/** Etwas unter dem Server-Limit (4 MB abzüglich Formular-Overhead). */
export const CLIENT_MAX_BYTES = 3_800_000;

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function resizeImage(file: File, maxEdge = CLIENT_MAX_EDGE): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Format kann der Browser nicht dekodieren (z. B. HEIC in Chrome) → Original, falls klein genug.
    if (file.size <= CLIENT_MAX_BYTES) return file;
    throw new Error("unreadable");
  }
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  for (const quality of [0.86, 0.75, 0.6]) {
    const blob = await toBlob(canvas, "image/jpeg", quality);
    if (blob && blob.size <= CLIENT_MAX_BYTES) return blob;
  }
  throw new Error("too_large");
}
