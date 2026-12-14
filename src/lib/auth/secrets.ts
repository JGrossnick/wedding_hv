/**
 * Zugriff auf die Auth-Secrets aus der Umgebung (`CODE_PEPPER`, `SESSION_SECRET`).
 *
 * Bewusst ohne `import "server-only"`, damit auch Skripte (z. B. `scripts/seed.ts`
 * via tsx) die Funktionen nutzen können. `node:crypto` verhindert ohnehin, dass diese
 * Module im Browser-Bundle landen. Secrets werden erst beim Aufruf gelesen (nicht beim
 * Import), damit `next build` ohne Secrets nicht scheitert und Tests sie setzen können.
 */

export const MIN_SECRET_LENGTH = 32;

/** Erkennungsmerkmale der Beispielwerte aus `.env.example` bzw. CI – nie in echter Production. */
const PLACEHOLDER_MARKERS = ["change-me", "not-for-production", "dev-only"];

export class MissingSecretError extends Error {
  constructor(name: string, reason: string) {
    super(`${name} ${reason}. Bitte in .env.local bzw. in den Vercel-Umgebungsvariablen setzen (siehe docs/SECURITY.md).`);
    this.name = "MissingSecretError";
  }
}

/**
 * Liest ein Secret und prüft es:
 * - fehlt/leer → Fehler (immer),
 * - `NODE_ENV=production` (auch `next start` für E2E) → mindestens 32 Zeichen,
 * - echtes Vercel-Production-Deployment (`VERCEL_ENV=production`) → keine Platzhalterwerte.
 */
export function readSecret(name: "CODE_PEPPER" | "SESSION_SECRET"): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new MissingSecretError(name, "fehlt");
  }
  if (process.env.NODE_ENV === "production" && value.length < MIN_SECRET_LENGTH) {
    throw new MissingSecretError(name, `ist zu kurz (mindestens ${MIN_SECRET_LENGTH} Zeichen)`);
  }
  if (process.env.VERCEL_ENV === "production" && PLACEHOLDER_MARKERS.some((m) => value.includes(m))) {
    throw new MissingSecretError(name, "enthält noch einen Beispielwert");
  }
  return value;
}
