/**
 * Regressionstests zum Security-Audit Phase 3 (docs/SECURITY.md „Audit-Ergebnis Phase 3“).
 * Die dynamischen Gegenproben (direkte Action-POSTs gegen den Production-Build) stehen in
 * tests/e2e/security.spec.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isDesignsystemEnabled } from "@/lib/designsystem";
import { contentSecurityPolicy, securityHeaders } from "@/lib/security-headers";
import { ImageRejectedError, processImage } from "@/lib/uploads/image";
import { escapeCsvCell } from "@/lib/stats/csv";
import { safeMarkdownUrl } from "@/components/content/Markdown";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("F1: 'use cache'-Funktionen nur mit Schlüssel aufrufbar", () => {
  it("falscher/fehlender Schlüssel → Fehler, richtiger Schlüssel → ok", async () => {
    vi.stubEnv("SESSION_SECRET", "test-session-secret-not-for-production-0000");
    const { assertCacheGuard, cacheGuardKey, CacheGuardError } = await import("@/lib/cache-guard");
    const key = cacheGuardKey();
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain("test-session-secret");
    expect(() => assertCacheGuard(key)).not.toThrow();
    for (const bad of [undefined, null, "", "home", 42, key.slice(1), key.toUpperCase(), ["x"]]) {
      expect(() => assertCacheGuard(bad)).toThrow(CacheGuardError);
    }
  });

  it("Schlüssel hängt vom Secret ab und ist zur Laufzeit ohne Secret nicht erzeugbar", async () => {
    vi.stubEnv("SESSION_SECRET", "secret-a-not-for-production-000000000000");
    const a = (await import("@/lib/cache-guard")).cacheGuardKey();
    vi.stubEnv("SESSION_SECRET", "secret-b-not-for-production-000000000000");
    const b = (await import("@/lib/cache-guard")).cacheGuardKey();
    expect(a).not.toBe(b);
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("NEXT_PHASE", "");
    const { cacheGuardKey } = await import("@/lib/cache-guard");
    expect(() => cacheGuardKey()).toThrow(/SESSION_SECRET/);
  });

  it("jede 'use cache'-Funktion in src/ prüft den Schlüssel als erste Anweisung", () => {
    const source = readFileSync(path.resolve(__dirname, "../../src/lib/content.ts"), "utf8");
    const blocks = source.split(/\n(?=async function |export async function |function )/);
    const cached = blocks.filter((b) => /^\s*"use cache/m.test(b));
    expect(cached.length).toBeGreaterThanOrEqual(5);
    for (const b of cached) {
      expect(b).toMatch(/^async function \w+\(guard: string[,)]/);
      expect(b).toMatch(/"use cache";\n\s*assertCacheGuard\(guard\);/);
    }
  });
});

describe("F2: Security-Header inkl. CSP", () => {
  it("CSP sperrt fremde Quellen, Framing, Plugins, base/form-Umleitung; kein eval in Production", () => {
    const csp = contentSecurityPolicy(false);
    for (const d of [
      "default-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "img-src 'self' blob: data:",
      "connect-src 'self'",
    ]) {
      expect(csp).toContain(d);
    }
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/https?:|\*/);
    expect(contentSecurityPolicy(true)).toContain("'unsafe-eval'");
  });

  it("alle Pflicht-Header sind gesetzt", () => {
    const keys = securityHeaders(false).map((h) => h.key);
    for (const k of [
      "Content-Security-Policy",
      "Cross-Origin-Opener-Policy",
      "Strict-Transport-Security",
      "X-Frame-Options",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
      "X-Robots-Tag",
    ]) {
      expect(keys).toContain(k);
    }
  });
});

describe("F3: Design-System-Vorschau nur in next dev", () => {
  it("Production-Builds (auch Preview / next start) → aus", () => {
    expect(isDesignsystemEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(isDesignsystemEnabled({ NODE_ENV: "production", VERCEL_ENV: "preview" })).toBe(false);
    expect(isDesignsystemEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(isDesignsystemEnabled({ NODE_ENV: "test" })).toBe(false);
  });
});

describe("Speicher: kein stiller Fallback auf das Dateisystem bei Vercel", () => {
  it("VERCEL gesetzt, aber keine Blob-Zugangsdaten → Fehler statt lokalem Ordner", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    const { photoStorage } = await import("@/lib/storage");
    expect(() => photoStorage()).toThrow(/Blob-Store/);
  });

  it("mit Blob-Zugang → Blob-Store; lokal ohne VERCEL → Ordner", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("BLOB_STORE_ID", "store_test");
    expect((await import("@/lib/storage")).photoStorage().kind).toBe("blob");
    vi.resetModules();
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    expect((await import("@/lib/storage")).photoStorage().kind).toBe("local");
  });
});

describe("Upload-Härtung (Ergänzung)", () => {
  /** PNG mit gültigem Kopf, das 12.000 × 6.000 px (72 MP) behauptet – Dekompressionsbombe. */
  async function hugePngHeader(): Promise<Buffer> {
    const small = await sharp({ create: { width: 1, height: 1, channels: 3, background: "#fff" } }).png().toBuffer();
    const buf = Buffer.from(small);
    // IHDR beginnt bei Byte 8 (Länge) + 4 (Typ) → Breite @16, Höhe @20, CRC @29.
    buf.writeUInt32BE(12_000, 16);
    buf.writeUInt32BE(6_000, 20);
    const { crc32 } = await import("node:zlib");
    buf.writeUInt32BE(crc32(buf.subarray(12, 29)) >>> 0, 29);
    return buf;
  }

  it("Bild mit > 50 MP wird vor dem Dekodieren abgelehnt", async () => {
    await expect(processImage(await hugePngHeader())).rejects.toMatchObject({ reason: "too_large_pixels" });
  });

  it("Polyglot (JPEG-Magic + HTML) und SVG werden abgelehnt", async () => {
    const polyglot = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("<html><script>alert(1)</script></html>")]);
    await expect(processImage(polyglot)).rejects.toBeInstanceOf(ImageRejectedError);
    await expect(processImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))).rejects.toMatchObject({
      reason: "type",
    });
  });
});

describe("Ausgabe-Kodierung (Gegenproben)", () => {
  it("Markdown-URLs: keine Skript-/Daten-URLs, keine fremden Bilder, keine protokoll-relativen Links", () => {
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "data:text/html,x", "vbscript:x", "//evil.example", "/\\evil.example", "http://evil.example"]) {
      expect(safeMarkdownUrl(bad, "href")).toBe("");
    }
    expect(safeMarkdownUrl("https://evil.example/x.png", "src")).toBe("");
    expect(safeMarkdownUrl("/api/fotos/12", "src")).toBe("/api/fotos/12");
    expect(safeMarkdownUrl("https://example.org/", "href")).toBe("https://example.org/");
  });

  it("CSV: Formel-Injektion wird entschärft", () => {
    for (const v of ["=HYPERLINK(\"http://x\")", "+1+1", "-1", "@SUM(A1)", "\t=1", "\r=1"]) {
      expect(escapeCsvCell(v).replace(/^"/, "").startsWith("'")).toBe(true);
    }
  });
});
