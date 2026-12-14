import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GUEST_CODE_DIGITS,
  GUEST_CODE_WORDS,
  codeEntropyInfo,
  decryptCodeForPrint,
  editDistance,
  encryptCodeForPrint,
  generateGuestCode,
  hashGuestCode,
  normalizeGuestCode,
} from "@/lib/auth/codes";

// Test values from .env.example (never real secrets).
const PEPPER = "dev-only-code-pepper-change-me-000000000000";

const D = "4821".padEnd(GUEST_CODE_DIGITS, "7");

describe("word list", () => {
  it("has at least 300 unique words", () => {
    expect(GUEST_CODE_WORDS.length).toBeGreaterThanOrEqual(300);
    expect(new Set(GUEST_CODE_WORDS).size).toBe(GUEST_CODE_WORDS.length);
  });

  it("uses only A–Z, 4–7 letters, no Q/X/Y/V, C only in CH/CK, no umlaut transcriptions", () => {
    for (const word of GUEST_CODE_WORDS) {
      expect(word, word).toMatch(/^[A-Z]{4,7}$/);
      expect(word, word).not.toMatch(/[QXYV]/);
      expect(word, word).not.toMatch(/C(?![HK])/);
      // AE/OE/UE only where it is genuine German spelling, never as umlaut transcription.
      if (/AE|OE|UE/.test(word)) expect(["MAUER", "TREUE"], word).toContain(word);
    }
  });

  it("keeps every pair of words at least 2 edits apart (one typo never yields another word)", () => {
    const close: string[] = [];
    for (let i = 0; i < GUEST_CODE_WORDS.length; i++) {
      for (let j = i + 1; j < GUEST_CODE_WORDS.length; j++) {
        if (editDistance(GUEST_CODE_WORDS[i], GUEST_CODE_WORDS[j]) < 2) {
          close.push(`${GUEST_CODE_WORDS[i]}/${GUEST_CODE_WORDS[j]}`);
        }
      }
    }
    expect(close).toEqual([]);
  });

  it("contains no blocked words", () => {
    for (const bad of ["ESEL", "GANS", "AFFE", "GIFT", "SARG", "KREBS", "BETT"]) {
      expect(GUEST_CODE_WORDS).not.toContain(bad);
    }
  });
});

describe("generateGuestCode", () => {
  it("produces canonical codes from the list", () => {
    const pattern = new RegExp(`^([A-Z]{4,7})-(\\d{${GUEST_CODE_DIGITS}})$`);
    for (let i = 0; i < 500; i++) {
      const code = generateGuestCode();
      const match = pattern.exec(code);
      expect(match, code).not.toBeNull();
      expect(GUEST_CODE_WORDS).toContain(match![1]);
      expect(normalizeGuestCode(code)).toBe(code);
    }
  });

  it("is not trivially repetitive", () => {
    const codes = new Set(Array.from({ length: 200 }, generateGuestCode));
    expect(codes.size).toBeGreaterThan(195);
  });
});

describe("normalizeGuestCode", () => {
  const canonical = `SONNE-${D}`;
  const variants = [
    `SONNE-${D}`,
    `sonne-${D}`,
    `Sonne ${D}`,
    ` sonne   ${D} `,
    `SONNE${D}`,
    `sonne–${D}`, // en dash
    `sonne_${D}`,
    `sonne.${D}`,
    `sonne / ${D}`,
    `S O N N E - ${D.split("").join(" ")}`,
    `${D} SONNE`, // digits first
    `${D}-sonne`,
    `SONNE-${D.replace(/1/g, "l")}`, // l instead of 1
    `S0NNE-${D}`, // zero instead of O
    `SONEN-${D}`, // transposed letters
    `SONNNE-${D}`, // extra letter
    `SONE-${D}`, // missing letter
    `SOMNE-${D}`, // wrong letter
  ];
  for (const input of variants) {
    it(`accepts ${JSON.stringify(input)}`, () => {
      expect(normalizeGuestCode(input)).toBe(canonical);
    });
  }

  it("maps O in the digit part to 0", () => {
    const digits = "1".repeat(GUEST_CODE_DIGITS - 1) + "0";
    expect(normalizeGuestCode(`ANKER-${digits.replace("0", "O")}`)).toBe(`ANKER-${digits}`);
  });

  it("accepts umlaut input that maps onto a transcription", () => {
    expect(normalizeGuestCode(`treüe ${D}`)).toBe(`TREUE-${D}`);
  });

  it("keeps unknown but well-formed words (codes printed before a list change stay valid)", () => {
    expect(normalizeGuestCode(`QQQQQ-${D}`)).toBe(`QQQQQ-${D}`);
  });

  const invalid = [
    "",
    "   ",
    "SONNE",
    D,
    `SONNE-${D}9`,
    `SONNE-${D.slice(1)}`,
    `SO-${D}`,
    `XYZ-${D}`,
    `SONNENSCHEIN-${D}`,
    `SONNE-${D}-SONNE`,
    `<script>-${D}`.replace("<script>", "<>"),
    "x".repeat(100),
  ];
  for (const input of invalid) {
    it(`rejects ${JSON.stringify(input)}`, () => {
      expect(normalizeGuestCode(input)).toBeNull();
    });
  }

  it("rejects non-strings", () => {
    expect(normalizeGuestCode(undefined as unknown as string)).toBeNull();
  });
});

describe("hashGuestCode", () => {
  beforeEach(() => vi.stubEnv("CODE_PEPPER", PEPPER));
  afterEach(() => vi.unstubAllEnvs());

  it("is deterministic and independent of the input spelling", () => {
    const h = hashGuestCode(`SONNE-${D}`);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashGuestCode(`sonne ${D}`)).toBe(h);
    expect(hashGuestCode(`SONEN${D}`)).toBe(h);
  });

  it("differs between codes and between peppers", () => {
    const a = hashGuestCode(`SONNE-${D}`);
    expect(hashGuestCode(`MOND-${D}`)).not.toBe(a);
    vi.stubEnv("CODE_PEPPER", PEPPER.replace("000", "111"));
    expect(hashGuestCode(`SONNE-${D}`)).not.toBe(a);
  });

  it("does not contain the code in clear text", () => {
    expect(hashGuestCode(`SONNE-${D}`)).not.toContain("SONNE");
  });

  it("throws without pepper", () => {
    vi.stubEnv("CODE_PEPPER", "");
    expect(() => hashGuestCode(`SONNE-${D}`)).toThrow(/CODE_PEPPER/);
  });

  it("throws with a short pepper in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CODE_PEPPER", "too-short");
    expect(() => hashGuestCode(`SONNE-${D}`)).toThrow(/zu kurz/);
  });

  it("throws with a placeholder pepper on a Vercel production deployment", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => hashGuestCode(`SONNE-${D}`)).toThrow(/Beispielwert/);
  });

  it("throws for invalid codes", () => {
    expect(() => hashGuestCode("nonsense")).toThrow();
  });
});

describe("encryptCodeForPrint / decryptCodeForPrint", () => {
  beforeEach(() => vi.stubEnv("CODE_PEPPER", PEPPER));
  afterEach(() => vi.unstubAllEnvs());

  it("round-trips and normalizes", () => {
    const enc = encryptCodeForPrint(`sonne ${D}`, "household-1");
    expect(enc.startsWith("v1.")).toBe(true);
    expect(enc).not.toContain("SONNE");
    expect(decryptCodeForPrint(enc, "household-1")).toBe(`SONNE-${D}`);
  });

  it("uses a fresh IV each time", () => {
    expect(encryptCodeForPrint(`SONNE-${D}`)).not.toBe(encryptCodeForPrint(`SONNE-${D}`));
  });

  it("detects tampering with the ciphertext", () => {
    const [v, iv, ct, tag] = encryptCodeForPrint(`SONNE-${D}`).split(".");
    const bytes = Buffer.from(ct, "base64url");
    bytes[0] ^= 0x01;
    expect(() => decryptCodeForPrint([v, iv, bytes.toString("base64url"), tag].join("."))).toThrow();
  });

  it("detects tampering with the tag", () => {
    const [v, iv, ct, tag] = encryptCodeForPrint(`SONNE-${D}`).split(".");
    const bytes = Buffer.from(tag, "base64url");
    bytes[15] ^= 0x80;
    expect(() => decryptCodeForPrint([v, iv, ct, bytes.toString("base64url")].join("."))).toThrow();
  });

  it("rejects a ciphertext moved to another household (AAD)", () => {
    const enc = encryptCodeForPrint(`SONNE-${D}`, "household-1");
    expect(() => decryptCodeForPrint(enc, "household-2")).toThrow();
  });

  it("fails with another pepper", () => {
    const enc = encryptCodeForPrint(`SONNE-${D}`);
    vi.stubEnv("CODE_PEPPER", PEPPER.replace("000", "111"));
    expect(() => decryptCodeForPrint(enc)).toThrow();
  });

  it("rejects malformed payloads", () => {
    expect(() => decryptCodeForPrint("garbage")).toThrow(/Format/);
    expect(() => decryptCodeForPrint("v1.a.b.c")).toThrow();
  });
});

describe("codeEntropyInfo", () => {
  it("reports words × 10^digits combinations", () => {
    const info = codeEntropyInfo();
    expect(info.words).toBe(GUEST_CODE_WORDS.length);
    expect(info.combinations).toBe(GUEST_CODE_WORDS.length * 10 ** GUEST_CODE_DIGITS);
    expect(info.bits).toBeGreaterThan(21);
  });
});
