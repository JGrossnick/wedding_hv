/**
 * Dateispeicher für Fotos: privater Vercel-Blob-Store – oder lokal ein Ordner.
 *
 * - Vercel Blob, sobald `BLOB_READ_WRITE_TOKEN` oder `BLOB_STORE_ID` (OIDC) gesetzt ist.
 *   Immer `access: "private"`; Pfade/URLs verlassen den Server nie (SECURITY.md §9).
 * - Sonst (nur lokale Entwicklung / E2E-Tests) Dateisystem unter `.data/blob/`
 *   (gitignored, überschreibbar mit `LOCAL_BLOB_DIR`). Auf Vercel ohne Blob-Zugang wird
 *   bewusst ein Fehler geworfen statt still ins flüchtige Dateisystem zu schreiben.
 */
import "server-only";
import { del, get, put } from "@vercel/blob";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export type StoredObject = { stream: ReadableStream<Uint8Array> };

export interface PhotoStorage {
  readonly kind: "blob" | "local";
  put(pathname: string, data: Buffer, contentType: string): Promise<void>;
  get(pathname: string): Promise<StoredObject | null>;
  del(pathnames: string[]): Promise<void>;
}

/** Erlaubte Pfade: `photos/<uuid>.webp` bzw. `photos/<uuid>-thumb.webp` (keine `..`, keine Namen). */
const PATHNAME = /^photos\/[a-z0-9-]{8,64}\.(webp|jpg)$/;

export function isSafePathname(pathname: string): boolean {
  return PATHNAME.test(pathname);
}

function assertSafe(pathname: string) {
  if (!isSafePathname(pathname)) throw new Error("storage: ungültiger Pfad");
}

export function hasBlobCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.BLOB_READ_WRITE_TOKEN?.trim() || env.BLOB_STORE_ID?.trim());
}

const blobStorage: PhotoStorage = {
  kind: "blob",
  async put(pathname, data, contentType) {
    assertSafe(pathname);
    await put(pathname, data, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: false });
  },
  async get(pathname) {
    assertSafe(pathname);
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return { stream: result.stream };
  },
  async del(pathnames) {
    const safe = pathnames.filter(isSafePathname);
    if (safe.length > 0) await del(safe);
  },
};

/** Lokaler Ordner – Implementierung auch für Unit-Tests direkt nutzbar. */
export function createLocalStorage(root: string): PhotoStorage {
  const file = (pathname: string) => {
    assertSafe(pathname);
    const full = path.resolve(root, pathname);
    if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error("storage: Pfad außerhalb des Speichers");
    return full;
  };
  return {
    kind: "local",
    async put(pathname, data) {
      const full = file(pathname);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, data, { flag: "wx" });
    },
    async get(pathname) {
      try {
        const data = await readFile(file(pathname));
        return {
          stream: new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(data));
              controller.close();
            },
          }),
        };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async del(pathnames) {
      for (const p of pathnames) {
        if (isSafePathname(p)) await rm(file(p), { force: true });
      }
    },
  };
}

let cached: PhotoStorage | null = null;

/** Der passende Speicher für diese Umgebung. */
export function photoStorage(): PhotoStorage {
  if (cached) return cached;
  if (hasBlobCredentials()) {
    cached = blobStorage;
  } else if (process.env.VERCEL) {
    throw new Error("storage: Kein Blob-Store verbunden (BLOB_STORE_ID bzw. BLOB_READ_WRITE_TOKEN fehlt).");
  } else {
    cached = createLocalStorage(process.env.LOCAL_BLOB_DIR || path.join(process.cwd(), ".data", "blob"));
  }
  return cached;
}
