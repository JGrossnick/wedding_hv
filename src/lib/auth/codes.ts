/**
 * Gast-Codes pro Haushalt: Format `WORT-12345` (z. B. `SONNE-48217`).
 *
 * - Erzeugung mit CSPRNG (`crypto.randomInt`).
 * - Eingabe tolerant (Groß/Klein, Leerzeichen, Bindestrich, O/0 und I/L/1 vertauscht,
 *   ein Tippfehler im Wort, Ziffern zuerst).
 * - Speicherung nur als HMAC-SHA256 mit `CODE_PEPPER` (nie Klartext).
 * - Für den Druckbogen zusätzlich AES-256-GCM-verschlüsselt (Schlüssel per HKDF aus
 *   `CODE_PEPPER`), damit Admins Codes/QR später erneut drucken können.
 *
 * ACHTUNG: `CODE_PEPPER` darf nach der Code-Erzeugung nie geändert werden – sonst
 * passen weder Hashes noch verschlüsselte Druck-Codes, alle Codes müssten neu erzeugt
 * und neu verteilt werden.
 *
 * Kein `import "server-only"`: wird auch vom Seed-Skript (tsx) genutzt.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt } from "node:crypto";
import { GUEST_CODE_WORDS } from "./code-words";
import { readSecret } from "./secrets";

export { GUEST_CODE_WORDS };

/**
 * Anzahl der Ziffern. Empfehlung in docs/SECURITY.md §3: auf 5 erhöhen („wie eine
 * Postleitzahl“). Nur ändern, BEVOR Codes gedruckt/verteilt werden – Codes mit anderer
 * Ziffernzahl werden danach von `normalizeGuestCode` abgelehnt.
 */
export const GUEST_CODE_DIGITS = 5;

const WORD_SET: ReadonlySet<string> = new Set(GUEST_CODE_WORDS);
const DIGIT_MOD = 10 ** GUEST_CODE_DIGITS;

/** Erzeugt einen neuen Code `WORT-12345` (kanonische Form). */
export function generateGuestCode(): string {
  const word = GUEST_CODE_WORDS[randomInt(GUEST_CODE_WORDS.length)];
  const digits = String(randomInt(DIGIT_MOD)).padStart(GUEST_CODE_DIGITS, "0");
  return `${word}-${digits}`;
}

/** Optimal String Alignment distance (Levenshtein + adjacent transposition). */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => {
    const row = new Array<number>(cols).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j < cols; j++) d[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[rows - 1][cols - 1];
}

/** Returns the single list word within one edit of `word`, or null if none/ambiguous. */
function correctWord(word: string): string | null {
  let match: string | null = null;
  for (const candidate of GUEST_CODE_WORDS) {
    if (Math.abs(candidate.length - word.length) > 1) continue;
    if (editDistance(candidate, word) === 1) {
      if (match !== null) return null;
      match = candidate;
    }
  }
  return match;
}

const UMLAUTS: Record<string, string> = { Ä: "AE", Ö: "OE", Ü: "UE", ß: "SS", ẞ: "SS" };

/**
 * Bringt eine Eingabe in die kanonische Form `WORT-12345` oder gibt `null` zurück.
 *
 * Toleriert: Groß/Klein, Leerzeichen, fehlende/andere Trennzeichen (–, _, ., /),
 * Ziffern vor dem Wort, O↔0 und I/L↔1 an der falschen Stelle, Umlaute, sowie genau
 * einen Tippfehler im Wort (nur wenn eindeutig einem Listenwort zuordenbar).
 * Ein Wort, das nicht (mehr) in der Liste steht, aber 4–7 Buchstaben hat, wird
 * unverändert akzeptiert – so bleiben bereits gedruckte Codes gültig.
 */
export function normalizeGuestCode(input: string): string | null {
  if (typeof input !== "string" || input.length > 64) return null;

  let s = input.normalize("NFC").toUpperCase();
  s = s.replace(/[ÄÖÜßẞ]/g, (ch) => UMLAUTS[ch] ?? ch);
  s = s.replace(/[^A-Z0-9]/g, "");

  const n = GUEST_CODE_DIGITS;
  // Usual order "SONNE48217"; fall back to digits first ("48217 SONNE").
  return canonicalize(s.slice(0, -n), s.slice(-n)) ?? canonicalize(s.slice(n), s.slice(0, n));
}

function canonicalize(rawWord: string, rawDigits: string): string | null {
  const digitPart = rawDigits.replace(/O/g, "0").replace(/[IL]/g, "1");
  const wordPart = rawWord.replace(/0/g, "O").replace(/1/g, "I");
  if (digitPart.length !== GUEST_CODE_DIGITS || !/^[0-9]+$/.test(digitPart)) return null;
  if (!/^[A-Z]{3,8}$/.test(wordPart)) return null;

  let word: string | null = wordPart;
  if (!WORD_SET.has(wordPart)) {
    const corrected = correctWord(wordPart);
    if (corrected) {
      word = corrected;
    } else if (wordPart.length < 4 || wordPart.length > 7) {
      word = null;
    }
  }
  return word ? `${word}-${digitPart}` : null;
}

/**
 * HMAC-SHA256 (hex) über die kanonische Form mit `CODE_PEPPER`.
 * Wirft, wenn der Code ungültig ist oder der Pepper fehlt/zu schwach ist.
 */
export function hashGuestCode(code: string): string {
  const canonical = normalizeGuestCode(code);
  if (!canonical) {
    throw new Error("hashGuestCode: ungültiger Code (erst normalizeGuestCode prüfen).");
  }
  return createHmac("sha256", readSecret("CODE_PEPPER")).update(`guest-code:v1:${canonical}`).digest("hex");
}

/** Kennzahlen zur Code-Stärke (für Doku und Admin-Hinweise). */
export function codeEntropyInfo(): { words: number; digits: number; combinations: number; bits: number } {
  const combinations = GUEST_CODE_WORDS.length * DIGIT_MOD;
  return {
    words: GUEST_CODE_WORDS.length,
    digits: GUEST_CODE_DIGITS,
    combinations,
    bits: Math.round(Math.log2(combinations) * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// Verschlüsselung für den Druckbogen (AES-256-GCM)
// ---------------------------------------------------------------------------

const PRINT_KEY_INFO = "wedding_hv/guest-code-print/v1";
const PRINT_PREFIX = "v1";

function printKey(): Buffer {
  const pepper = readSecret("CODE_PEPPER");
  return Buffer.from(hkdfSync("sha256", pepper, "wedding_hv", PRINT_KEY_INFO, 32));
}

/**
 * Verschlüsselt einen Code für die spätere Druckansicht.
 * `context` (z. B. die Haushalts-ID) wird als AAD gebunden: Ein Chiffrat lässt sich
 * dann nicht in eine andere Zeile kopieren. Format: `v1.<iv>.<ciphertext>.<tag>` (base64url).
 */
export function encryptCodeForPrint(code: string, context = ""): string {
  const canonical = normalizeGuestCode(code);
  if (!canonical) throw new Error("encryptCodeForPrint: ungültiger Code.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", printKey(), iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(canonical, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PRINT_PREFIX, iv.toString("base64url"), ciphertext.toString("base64url"), tag.toString("base64url")].join(".");
}

/** Entschlüsselt einen Druck-Code. Wirft bei Manipulation, falschem Kontext oder Schlüssel. */
export function decryptCodeForPrint(payload: string, context = ""): string {
  const parts = payload.split(".");
  if (parts.length !== 4 || parts[0] !== PRINT_PREFIX) {
    throw new Error("decryptCodeForPrint: unbekanntes Format.");
  }
  const [, ivB64, ctB64, tagB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("decryptCodeForPrint: beschädigte Daten.");
  }
  const decipher = createDecipheriv("aes-256-gcm", printKey(), iv);
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(Buffer.from(ctB64, "base64url")), decipher.final()]).toString("utf8");
  const canonical = normalizeGuestCode(plain);
  if (!canonical || canonical !== plain) throw new Error("decryptCodeForPrint: unerwarteter Inhalt.");
  return canonical;
}
