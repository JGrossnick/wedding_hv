/**
 * Sitzungstoken, Cookie-Optionen, Laufzeiten und IP-Pseudonymisierung.
 *
 * - Token: 32 zufällige Bytes (base64url, 43 Zeichen) – nur im Cookie.
 * - Datenbank: nur SHA-256(Token) als hex. Ein DB-Leck liefert keine nutzbaren Cookies.
 * - Cookie: `__Host-hv_session` (Production) bzw. `hv_session` (Entwicklung, http).
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { readSecret } from "./secrets";

export type SessionRole = "guest" | "admin";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Laufzeiten. Gleitend: siehe `computeSessionRenewal`. */
export const SESSION_POLICY = {
  guest: {
    /** Gültigkeit ab Login bzw. letzter Verlängerung. */
    ttlMs: 180 * DAY_MS,
    /** Verlängern, sobald weniger als diese Restlaufzeit übrig ist. */
    renewBelowMs: 90 * DAY_MS,
    /** Harte Obergrenze ab Erstellung (Browser kappen Cookies ohnehin bei 400 Tagen). */
    absoluteMaxMs: 400 * DAY_MS,
  },
  admin: {
    ttlMs: 14 * DAY_MS,
    renewBelowMs: 7 * DAY_MS,
    /** Admins melden sich spätestens nach 30 Tagen neu an. */
    absoluteMaxMs: 30 * DAY_MS,
  },
} as const satisfies Record<SessionRole, { ttlMs: number; renewBelowMs: number; absoluteMaxMs: number }>;

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Neues Sitzungstoken (base64url, 43 Zeichen). Nur ins Cookie, nie in DB oder Logs. */
export function generateSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Formprüfung vor jedem DB-Lookup (verwirft Müll-Cookies ohne Abfrage). */
export function isWellFormedSessionToken(token: unknown): token is string {
  return typeof token === "string" && TOKEN_PATTERN.test(token);
}

/** SHA-256 (hex) des Tokens – das ist der Primärschlüssel/Lookup-Wert in `sessions`. */
export function hashSessionToken(token: string): string {
  if (!isWellFormedSessionToken(token)) {
    throw new Error("hashSessionToken: ungültiges Token-Format.");
  }
  return createHash("sha256").update(token).digest("hex");
}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/** Cookie-Name: `__Host-`-Präfix erzwingt Secure, Path=/ und keine Domain (nur Production). */
export function sessionCookieName(): string {
  return isProduction() ? "__Host-hv_session" : "hv_session";
}

/** Beide möglichen Namen – der Proxy prüft optimistisch auf einen davon. */
export const SESSION_COOKIE_NAMES = ["__Host-hv_session", "hv_session"] as const;

export type SessionCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
};

/**
 * Optionen für `cookies().set(sessionCookieName(), token, options)`.
 * `maxAge` in Sekunden, passend zur Rolle bzw. zur DB-Ablaufzeit.
 */
export function sessionCookieOptions(role: SessionRole, expiresAt?: Date, now: Date = new Date()): SessionCookieOptions {
  const ms = expiresAt ? Math.max(0, expiresAt.getTime() - now.getTime()) : SESSION_POLICY[role].ttlMs;
  return {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(ms / 1000),
  };
}

/** Ablaufzeit einer neuen Sitzung. */
export function newSessionExpiry(role: SessionRole, now: Date = new Date()): Date {
  return new Date(now.getTime() + SESSION_POLICY[role].ttlMs);
}

/** true, wenn die Sitzung abgelaufen ist (DB-Ablauf oder absolute Obergrenze). */
export function isSessionExpired(
  session: { role: SessionRole; createdAt: Date; expiresAt: Date },
  now: Date = new Date(),
): boolean {
  const hardLimit = session.createdAt.getTime() + SESSION_POLICY[session.role].absoluteMaxMs;
  return now.getTime() >= session.expiresAt.getTime() || now.getTime() >= hardLimit;
}

/**
 * Gleitende Verlängerung: Liefert die neue Ablaufzeit, wenn die Restlaufzeit unter
 * `renewBelowMs` gefallen ist – sonst `null` (keine Schreiboperation nötig).
 * Die neue Ablaufzeit überschreitet nie `createdAt + absoluteMaxMs`.
 * Abgelaufene Sitzungen werden nie verlängert.
 */
export function computeSessionRenewal(
  session: { role: SessionRole; createdAt: Date; expiresAt: Date },
  now: Date = new Date(),
): Date | null {
  if (isSessionExpired(session, now)) return null;
  const policy = SESSION_POLICY[session.role];
  if (session.expiresAt.getTime() - now.getTime() >= policy.renewBelowMs) return null;
  const hardLimit = session.createdAt.getTime() + policy.absoluteMaxMs;
  const next = Math.min(now.getTime() + policy.ttlMs, hardLimit);
  return next > session.expiresAt.getTime() ? new Date(next) : null;
}

/**
 * Pseudonymisierte IP für Rate-Limiting (`login_attempts.ip_hash`):
 * HMAC-SHA256 mit `SESSION_SECRET`, auf 32 hex-Zeichen (128 Bit) gekürzt.
 * Ohne Secret nicht auf die IP zurückrechenbar; Einträge nach 24 h löschen.
 */
export function hashIp(ip: string): string {
  const normalized = ip.trim().toLowerCase() || "unknown";
  return createHmac("sha256", readSecret("SESSION_SECRET")).update(`ip:v1:${normalized}`).digest("hex").slice(0, 32);
}
