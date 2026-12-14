import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SESSION_POLICY,
  computeSessionRenewal,
  generateSessionToken,
  hashIp,
  hashSessionToken,
  isSessionExpired,
  isWellFormedSessionToken,
  newSessionExpiry,
  sessionCookieName,
  sessionCookieOptions,
} from "@/lib/auth/tokens";

const SESSION_SECRET = "dev-only-session-secret-change-me-0000000000";
const DAY = 24 * 60 * 60 * 1000;

afterEach(() => vi.unstubAllEnvs());

describe("session tokens", () => {
  it("are 32 random bytes in base64url", () => {
    const token = generateSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(generateSessionToken()).not.toBe(token);
  });

  it("are stored only as SHA-256 hex", () => {
    const token = generateSessionToken();
    const hash = hashSessionToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
  });

  it("rejects malformed cookies before any lookup", () => {
    expect(isWellFormedSessionToken("abc")).toBe(false);
    expect(isWellFormedSessionToken(undefined)).toBe(false);
    expect(isWellFormedSessionToken("a".repeat(42) + "=")).toBe(false);
    expect(() => hashSessionToken("' OR 1=1 --")).toThrow();
  });
});

describe("cookie options", () => {
  it("uses __Host- prefix and secure in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(sessionCookieName()).toBe("__Host-hv_session");
    expect(sessionCookieOptions("guest")).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 180 * 24 * 60 * 60,
    });
  });

  it("uses a plain name without secure in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(sessionCookieName()).toBe("hv_session");
    const opts = sessionCookieOptions("admin");
    expect(opts.secure).toBe(false);
    expect(opts.httpOnly).toBe(true);
    expect(opts.maxAge).toBe(14 * 24 * 60 * 60);
  });

  it("derives maxAge from a given expiry", () => {
    const now = new Date("2027-01-01T00:00:00Z");
    expect(sessionCookieOptions("guest", new Date(now.getTime() + DAY), now).maxAge).toBe(86_400);
    expect(sessionCookieOptions("guest", new Date(now.getTime() - DAY), now).maxAge).toBe(0);
  });
});

describe("session lifetime", () => {
  const now = new Date("2027-01-01T00:00:00Z");

  it("sets 180 days for guests and 14 for admins", () => {
    expect(newSessionExpiry("guest", now).getTime() - now.getTime()).toBe(180 * DAY);
    expect(newSessionExpiry("admin", now).getTime() - now.getTime()).toBe(14 * DAY);
  });

  it("does not renew while more than half the lifetime is left", () => {
    const session = { role: "guest" as const, createdAt: now, expiresAt: new Date(now.getTime() + 100 * DAY) };
    expect(computeSessionRenewal(session, now)).toBeNull();
  });

  it("renews to a full term once below the threshold", () => {
    const session = { role: "guest" as const, createdAt: new Date(now.getTime() - 100 * DAY), expiresAt: new Date(now.getTime() + 80 * DAY) };
    expect(computeSessionRenewal(session, now)?.getTime()).toBe(now.getTime() + SESSION_POLICY.guest.ttlMs);
  });

  it("never extends beyond the absolute maximum", () => {
    const createdAt = new Date(now.getTime() - 25 * DAY);
    const session = { role: "admin" as const, createdAt, expiresAt: new Date(now.getTime() + 2 * DAY) };
    expect(computeSessionRenewal(session, now)?.getTime()).toBe(createdAt.getTime() + 30 * DAY);
  });

  it("never renews expired sessions", () => {
    const session = { role: "admin" as const, createdAt: new Date(now.getTime() - 20 * DAY), expiresAt: new Date(now.getTime() - 1) };
    expect(isSessionExpired(session, now)).toBe(true);
    expect(computeSessionRenewal(session, now)).toBeNull();
  });

  it("treats sessions past the absolute maximum as expired", () => {
    const session = { role: "admin" as const, createdAt: new Date(now.getTime() - 31 * DAY), expiresAt: new Date(now.getTime() + DAY) };
    expect(isSessionExpired(session, now)).toBe(true);
  });
});

describe("hashIp", () => {
  it("pseudonymizes deterministically and truncates", () => {
    vi.stubEnv("SESSION_SECRET", SESSION_SECRET);
    const h = hashIp("203.0.113.7");
    expect(h).toMatch(/^[0-9a-f]{32}$/);
    expect(hashIp(" 203.0.113.7 ")).toBe(h);
    expect(hashIp("203.0.113.8")).not.toBe(h);
    expect(h).not.toContain("203");
  });

  it("requires SESSION_SECRET", () => {
    vi.stubEnv("SESSION_SECRET", "");
    expect(() => hashIp("203.0.113.7")).toThrow(/SESSION_SECRET/);
  });
});
