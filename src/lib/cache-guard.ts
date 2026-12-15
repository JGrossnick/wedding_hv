/**
 * Schutz für nicht exportierte `'use cache'`-Funktionen (Audit Phase 3, Fund F1).
 *
 * Next.js registriert jede `'use cache'`-Funktion intern als Server-Referenz. Wer ihre (pro Build
 * gesalzene, nicht ausgelieferte) ID kennt, kann sie per POST mit `Next-Action: <id>` direkt
 * aufrufen – OHNE die Sitzungsprüfung der exportierten Hülle (im Audit nachgewiesen). Deshalb
 * bekommt jede gecachte Funktion als erstes Argument diesen Schlüssel und prüft ihn selbst.
 *
 * Der Schlüssel ist ein HMAC aus `SESSION_SECRET` (deterministisch: kein Zufall auf Modulebene,
 * den Cache Components beim Prerendern als synchrones I/O werten würde; gleiche Cache-Keys auf
 * allen Instanzen). Er verlässt den Server nie. Nur während `next build` (statische Seiten wie
 * /datenschutz) darf das Secret fehlen – zur Laufzeit gilt `readSecret()`.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readSecret } from "@/lib/auth/secrets";

const LABEL = "wedding-hv/use-cache-guard/v1";

function secret(): string {
  if (process.env.NEXT_PHASE === "phase-production-build" && !process.env.SESSION_SECRET) return "build-only";
  return readSecret("SESSION_SECRET");
}

let cached: { secret: string; key: string } | null = null;

/** Schlüssel, den die exportierten (sitzungsprüfenden) Funktionen an die Cache-Funktion geben. */
export function cacheGuardKey(): string {
  const s = secret();
  if (cached?.secret !== s) cached = { secret: s, key: createHmac("sha256", s).update(LABEL).digest("hex") };
  return cached.key;
}

export class CacheGuardError extends Error {
  constructor() {
    super("cache_guard_rejected");
    this.name = "CacheGuardError";
  }
}

/** Erste Zeile jeder `'use cache'`-Funktion: falscher/fehlender Schlüssel → Fehler, keine Daten. */
export function assertCacheGuard(key: unknown): void {
  const expected = Buffer.from(cacheGuardKey(), "utf8");
  const given = Buffer.from(typeof key === "string" ? key : "", "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new CacheGuardError();
}
