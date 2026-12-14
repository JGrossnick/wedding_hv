/**
 * Admin-Passwörter: scrypt (node:crypto), Parameter + Salt im Hash-String.
 *
 * Format (PHC-ähnlich): `$scrypt$ln=15,r=8,p=1$<salt base64url>$<hash base64url>`
 *
 * Parameterwahl: N = 2^15, r = 8, p = 1 → 32 MiB Speicher, auf einer Vercel-Function
 * (1 vCPU) ca. 50–100 ms pro Prüfung. Das entspricht der OWASP-Mindestempfehlung für
 * scrypt (N=2^15, r=8, p=1), bremst Offline-Angriffe nach einem DB-Leck deutlich und
 * bleibt für die Login-Latenz unauffällig. Bei stärkerer Hardware `ln` erhöhen; alte
 * Hashes werden über `passwordNeedsRehash` beim nächsten Login erneuert.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { z } from "zod";

export const SCRYPT_PARAMS = { ln: 15, r: 8, p: 1 } as const;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
/** Obergrenzen beim Verifizieren: schützt vor manipulierten Hash-Strings (Speicher-DoS). */
const MAX_LN = 20;
const MAX_R = 16;
const MAX_P = 4;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 200;

/**
 * Passwort-Regeln (NIST SP 800-63B): Länge statt Zeichenklassen-Zwang, Passphrasen
 * erlaubt. Mindestens 12, höchstens 200 Zeichen, nicht nur Leerzeichen, nicht ein
 * einziges wiederholtes Zeichen.
 */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Das Passwort braucht mindestens ${PASSWORD_MIN_LENGTH} Zeichen.`)
  .max(PASSWORD_MAX_LENGTH, `Das Passwort darf höchstens ${PASSWORD_MAX_LENGTH} Zeichen haben.`)
  .refine((value) => value.trim().length >= PASSWORD_MIN_LENGTH, {
    message: `Das Passwort braucht mindestens ${PASSWORD_MIN_LENGTH} Zeichen ohne Leerzeichen am Rand.`,
  })
  .refine((value) => new Set(value).size > 1, {
    message: "Bitte nicht nur ein einziges Zeichen wiederholen.",
  });

function scrypt(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize("NFKC"), salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

function scryptOptions(ln: number, r: number, p: number): ScryptOptions {
  const N = 2 ** ln;
  // Node's default maxmem (32 MiB) is too small for N=2^15, r=8 (needs 128*N*r bytes + overhead).
  return { N, r, p, maxmem: 128 * N * r * p + 16 * 1024 * 1024 };
}

/** Erzeugt einen scrypt-Hash-String. Validiert die Länge (nicht die Regeln – dafür `passwordSchema`). */
export async function hashPassword(password: string): Promise<string> {
  if (password.length === 0 || password.length > PASSWORD_MAX_LENGTH) {
    throw new Error("hashPassword: ungültige Passwortlänge.");
  }
  const { ln, r, p } = SCRYPT_PARAMS;
  const salt = randomBytes(SALT_LENGTH);
  const key = await scrypt(password, salt, KEY_LENGTH, scryptOptions(ln, r, p));
  return `$scrypt$ln=${ln},r=${r},p=${p}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

type ParsedHash = { ln: number; r: number; p: number; salt: Buffer; key: Buffer };

function parseHash(stored: string): ParsedHash | null {
  const match = /^\$scrypt\$ln=(\d{1,2}),r=(\d{1,2}),p=(\d)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(stored);
  if (!match) return null;
  const [, lnS, rS, pS, saltS, keyS] = match;
  const ln = Number(lnS);
  const r = Number(rS);
  const p = Number(pS);
  if (ln < 10 || ln > MAX_LN || r < 1 || r > MAX_R || p < 1 || p > MAX_P) return null;
  const salt = Buffer.from(saltS, "base64url");
  const key = Buffer.from(keyS, "base64url");
  if (salt.length < 16 || key.length < 16 || key.length > 64) return null;
  return { ln, r, p, salt, key };
}

/** Prüft ein Passwort zeitkonstant gegen einen gespeicherten Hash. Ungültige Hashes → false. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (typeof password !== "string" || password.length === 0 || password.length > PASSWORD_MAX_LENGTH) {
    return false;
  }
  const parsed = parseHash(stored);
  if (!parsed) return false;
  const candidate = await scrypt(password, parsed.salt, parsed.key.length, scryptOptions(parsed.ln, parsed.r, parsed.p));
  return candidate.length === parsed.key.length && timingSafeEqual(candidate, parsed.key);
}

/** true, wenn der Hash mit schwächeren als den aktuellen Parametern erzeugt wurde. */
export function passwordNeedsRehash(stored: string): boolean {
  const parsed = parseHash(stored);
  if (!parsed) return true;
  return parsed.ln < SCRYPT_PARAMS.ln || parsed.r < SCRYPT_PARAMS.r || parsed.key.length < KEY_LENGTH;
}

let dummyHash: Promise<string> | null = null;

/**
 * Für unbekannte Admin-Namen: führt eine gleich teure Prüfung durch und liefert immer
 * false. So verrät die Antwortzeit nicht, ob ein Admin-Name existiert.
 */
export async function verifyPasswordAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword(randomBytes(24).toString("base64url"));
  await verifyPassword(password.slice(0, PASSWORD_MAX_LENGTH) || "x", await dummyHash);
  return false;
}
