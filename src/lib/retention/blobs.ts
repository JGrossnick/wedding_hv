/**
 * Löschen von Foto-Dateien für die Löschfristen – über die Storage-Abstraktion
 * (`src/lib/storage/`: privater Vercel-Blob-Store bzw. lokaler Ordner in Entwicklung/E2E).
 */
import "server-only";
import { photoStorage } from "@/lib/storage";
import type { DeleteBlobs } from "./purge";

const BATCH = 100;

/** Löscht Dateien anhand ihrer Pfadnamen. Fehlende Dateien sind kein Fehler. */
export const deleteBlobs: DeleteBlobs = async (pathnames) => {
  const unique = [...new Set(pathnames.filter((p) => p.length > 0))];
  const storage = photoStorage();
  for (let i = 0; i < unique.length; i += BATCH) {
    await storage.del(unique.slice(i, i + BATCH));
  }
};
