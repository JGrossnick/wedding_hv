/**
 * Rate-Limiting für Logins – reine Entscheidungslogik, ohne DB-Zugriff.
 *
 * Der Aufrufer (Login-Action) zählt in `login_attempts` die FEHLversuche im Fenster
 * (letzte 15 min) pro pseudonymisierter IP und global (je Login-Art) und fragt hier,
 * ob ein weiterer Versuch erlaubt ist. Erfolgreiche Logins setzen die Zähler NICHT
 * zurück (sonst könnte ein Angreifer mit einem eigenen gültigen Code weiterraten).
 *
 * Begründung der Grenzwerte (Rechnung in docs/SECURITY.md §3):
 * - Gast: 10 Fehlversuche/15 min/IP reicht für Vertipper (auch mehrere Personen hinter
 *   derselben IP, z. B. WLAN der Location) und erlaubt einer IP nur 960 Versuche/Tag.
 * - Global: Ab 100 Fehlversuchen/15 min wird jede Antwort verzögert, ab 200 sind
 *   Gast-Code-Logins bis zum Abklingen gesperrt. Das deckelt auch verteilte Angriffe
 *   (beliebig viele IPs) auf max. 800 Versuche/Stunde. Bestehende Sitzungen sind nicht
 *   betroffen; Admins haben ein eigenes Kontingent und können weiter eingreifen.
 * - Admin: 5/15 min/IP, global 50/15 min. Passwörter ≥ 12 Zeichen sind online nicht
 *   erratbar; die Grenze dämpft vor allem Passwort-Spraying.
 */

export type LoginKind = "guest" | "admin";

export const RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

export const RATE_LIMITS = {
  guest: { perIp: 10, globalSlowdown: 100, globalBlock: 200 },
  admin: { perIp: 5, globalSlowdown: 20, globalBlock: 50 },
} as const satisfies Record<LoginKind, { perIp: number; globalSlowdown: number; globalBlock: number }>;

/** Künstliche Verzögerung der Antwort, solange die globale Bremse aktiv ist. */
export const GLOBAL_SLOWDOWN_DELAY_MS = 2_000;

export type RateLimitInput = {
  kind: LoginKind;
  /** Fehlversuche dieser (gehashten) IP im Fenster. */
  ipFailures: number;
  /** Fehlversuche aller IPs (dieser Login-Art) im Fenster. */
  globalFailures: number;
  /** Alter des ältesten IP-Fehlversuchs im Fenster in Sekunden (für genaue Wartezeit). */
  oldestIpFailureAgeSeconds?: number;
  /** Alter des ältesten globalen Fehlversuchs im Fenster in Sekunden. */
  oldestGlobalFailureAgeSeconds?: number;
};

export type RateLimitDecision =
  | { allowed: true; delayMs: number }
  | { allowed: false; reason: "ip" | "global"; retryAfterSeconds: number };

function retryAfter(oldestAgeSeconds: number | undefined): number {
  if (oldestAgeSeconds === undefined || !Number.isFinite(oldestAgeSeconds)) return RATE_LIMIT_WINDOW_SECONDS;
  const remaining = Math.ceil(RATE_LIMIT_WINDOW_SECONDS - Math.max(0, oldestAgeSeconds));
  return Math.min(RATE_LIMIT_WINDOW_SECONDS, Math.max(1, remaining));
}

function count(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * Entscheidet VOR der Code-/Passwortprüfung, ob ein Versuch zugelassen wird.
 * Gesperrt wird, sobald die Zahl bisheriger Fehlversuche die Grenze erreicht hat
 * (d. h. bei `perIp = 10` sind genau 10 Fehlversuche möglich).
 */
export function decideRateLimit(input: RateLimitInput): RateLimitDecision {
  const limits = RATE_LIMITS[input.kind];
  const ipFailures = count(input.ipFailures);
  const globalFailures = count(input.globalFailures);

  if (ipFailures >= limits.perIp) {
    return { allowed: false, reason: "ip", retryAfterSeconds: retryAfter(input.oldestIpFailureAgeSeconds) };
  }
  if (globalFailures >= limits.globalBlock) {
    return { allowed: false, reason: "global", retryAfterSeconds: retryAfter(input.oldestGlobalFailureAgeSeconds) };
  }
  return { allowed: true, delayMs: globalFailures >= limits.globalSlowdown ? GLOBAL_SLOWDOWN_DELAY_MS : 0 };
}

/**
 * Freundliche, nicht verratende Meldung für gesperrte Versuche (du-Form).
 * Der Hinweis auf Einladungskarte/Brautpaar gilt nur für Gäste, nicht für Admins.
 */
export function rateLimitMessage(
  decision: Extract<RateLimitDecision, { allowed: false }>,
  kind: LoginKind = "guest",
): string {
  const minutes = Math.max(1, Math.ceil(decision.retryAfterSeconds / 60));
  const wait = minutes === 1 ? "eine Minute" : `${minutes} Minuten`;
  if (kind === "admin") {
    return decision.reason === "ip"
      ? `Zu viele Versuche. Bitte warte ${wait} und probiere es dann noch einmal.`
      : `Gerade gibt es sehr viele Anmeldeversuche. Bitte probiere es in ${wait} noch einmal.`;
  }
  return decision.reason === "ip"
    ? `Zu viele Versuche. Bitte warte ${wait} und probiere es dann noch einmal. Tipp: Den Code findest du auf deiner Einladungskarte.`
    : `Gerade gibt es sehr viele Anmeldeversuche. Bitte probiere es in ${wait} noch einmal oder melde dich beim Brautpaar.`;
}

/**
 * Erwartete Zahl von Rateversuchen, bis mit Wahrscheinlichkeit `probability` mindestens
 * einer von `validCodes` gültigen Codes getroffen wird (Ziehen ohne Zurücklegen).
 */
export function guessesForProbability(combinations: number, validCodes: number, probability = 0.5): number {
  // P(kein Treffer nach k Versuchen) ≈ (1 - k/C)^v  ⇒  k = C · (1 - (1-p)^(1/v))
  return Math.ceil(combinations * (1 - Math.pow(1 - probability, 1 / validCodes)));
}

/** Stunden, die ein Angreifer mit `ips` Adressen unter diesen Grenzwerten braucht. */
export function attackHours(guesses: number, ips: number, kind: LoginKind = "guest"): number {
  const windowsPerHour = 3600 / RATE_LIMIT_WINDOW_SECONDS;
  const perHour = Math.min(ips * RATE_LIMITS[kind].perIp, RATE_LIMITS[kind].globalBlock) * windowsPerHour;
  return guesses / perHour;
}
