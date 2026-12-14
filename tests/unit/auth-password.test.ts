import { describe, expect, it } from "vitest";
import {
  hashPassword,
  passwordNeedsRehash,
  passwordSchema,
  verifyPassword,
  verifyPasswordAgainstDummy,
} from "@/lib/auth/password";

const PASSWORD = "korrekt Pferd Batterie Klammer";

describe("hashPassword / verifyPassword", () => {
  it("verifies the right password and rejects wrong ones", async () => {
    const hash = await hashPassword(PASSWORD);
    expect(hash).toMatch(/^\$scrypt\$ln=15,r=8,p=1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(hash).not.toContain(PASSWORD);
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword(PASSWORD + " ", hash)).toBe(false);
    expect(await verifyPassword("korrekt pferd batterie klammer", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashPassword(PASSWORD)).not.toBe(await hashPassword(PASSWORD));
  });

  it("returns false for malformed or dangerous hash strings", async () => {
    expect(await verifyPassword(PASSWORD, "")).toBe(false);
    expect(await verifyPassword(PASSWORD, "plaintext")).toBe(false);
    // Absurd cost parameters (memory DoS) are refused instead of computed.
    expect(await verifyPassword(PASSWORD, "$scrypt$ln=30,r=8,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAA")).toBe(false);
  });

  it("rejects overlong input without hashing", async () => {
    const hash = await hashPassword(PASSWORD);
    expect(await verifyPassword("a".repeat(10_000), hash)).toBe(false);
  });

  it("flags weaker hashes for rehash", async () => {
    expect(passwordNeedsRehash(await hashPassword(PASSWORD))).toBe(false);
    expect(passwordNeedsRehash("$scrypt$ln=14,r=8,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).toBe(true);
    expect(passwordNeedsRehash("garbage")).toBe(true);
  });

  it("dummy verification always fails", async () => {
    expect(await verifyPasswordAgainstDummy(PASSWORD)).toBe(false);
  });
});

describe("passwordSchema", () => {
  it("accepts passphrases with at least 12 characters", () => {
    expect(passwordSchema.safeParse(PASSWORD).success).toBe(true);
    expect(passwordSchema.safeParse("abcdefghijkl").success).toBe(true);
  });

  it("rejects short, padded, monotonous or overlong passwords", () => {
    expect(passwordSchema.safeParse("kurz").success).toBe(false);
    expect(passwordSchema.safeParse("abcdefghijk").success).toBe(false);
    expect(passwordSchema.safeParse("   abcdefgh   ").success).toBe(false);
    expect(passwordSchema.safeParse("aaaaaaaaaaaaaaaa").success).toBe(false);
    expect(passwordSchema.safeParse("a".repeat(201) + "b").success).toBe(false);
  });

  it("returns German error messages", () => {
    const result = passwordSchema.safeParse("kurz");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toMatch(/mindestens 12 Zeichen/);
  });
});
