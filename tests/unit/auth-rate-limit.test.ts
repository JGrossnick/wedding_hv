import { describe, expect, it } from "vitest";
import { codeEntropyInfo } from "@/lib/auth/codes";
import {
  GLOBAL_SLOWDOWN_DELAY_MS,
  RATE_LIMITS,
  RATE_LIMIT_WINDOW_SECONDS,
  attackHours,
  decideRateLimit,
  guessesForProbability,
  rateLimitMessage,
} from "@/lib/auth/rate-limit";

describe("decideRateLimit – guest", () => {
  it("allows up to 10 failures per IP, then blocks", () => {
    expect(decideRateLimit({ kind: "guest", ipFailures: 9, globalFailures: 9 })).toEqual({ allowed: true, delayMs: 0 });
    const blocked = decideRateLimit({ kind: "guest", ipFailures: 10, globalFailures: 10 });
    expect(blocked).toEqual({ allowed: false, reason: "ip", retryAfterSeconds: RATE_LIMIT_WINDOW_SECONDS });
  });

  it("computes the exact wait from the oldest failure", () => {
    const d = decideRateLimit({ kind: "guest", ipFailures: 12, globalFailures: 12, oldestIpFailureAgeSeconds: 600 });
    expect(d).toEqual({ allowed: false, reason: "ip", retryAfterSeconds: 300 });
    const late = decideRateLimit({ kind: "guest", ipFailures: 12, globalFailures: 12, oldestIpFailureAgeSeconds: 5000 });
    expect(late).toMatchObject({ retryAfterSeconds: 1 });
  });

  it("slows down from 100 global failures", () => {
    expect(decideRateLimit({ kind: "guest", ipFailures: 0, globalFailures: 99 })).toEqual({ allowed: true, delayMs: 0 });
    expect(decideRateLimit({ kind: "guest", ipFailures: 0, globalFailures: 100 })).toEqual({
      allowed: true,
      delayMs: GLOBAL_SLOWDOWN_DELAY_MS,
    });
  });

  it("blocks all guest code logins from 200 global failures", () => {
    expect(decideRateLimit({ kind: "guest", ipFailures: 0, globalFailures: 200 })).toMatchObject({
      allowed: false,
      reason: "global",
    });
  });

  it("treats invalid counts as zero", () => {
    expect(decideRateLimit({ kind: "guest", ipFailures: Number.NaN, globalFailures: -5 })).toEqual({
      allowed: true,
      delayMs: 0,
    });
  });
});

describe("decideRateLimit – admin", () => {
  it("allows 5 failures per IP", () => {
    expect(decideRateLimit({ kind: "admin", ipFailures: 4, globalFailures: 4 }).allowed).toBe(true);
    expect(decideRateLimit({ kind: "admin", ipFailures: 5, globalFailures: 5 })).toMatchObject({ allowed: false, reason: "ip" });
  });

  it("has its own, lower global limit", () => {
    expect(decideRateLimit({ kind: "admin", ipFailures: 0, globalFailures: RATE_LIMITS.admin.globalBlock })).toMatchObject({
      allowed: false,
      reason: "global",
    });
  });
});

describe("rateLimitMessage", () => {
  it("is friendly German and does not leak details", () => {
    const msg = rateLimitMessage({ allowed: false, reason: "ip", retryAfterSeconds: 300 });
    expect(msg).toMatch(/5 Minuten/);
    expect(msg).not.toMatch(/\bIP\b|global/i);
    expect(rateLimitMessage({ allowed: false, reason: "global", retryAfterSeconds: 30 })).toMatch(/eine Minute/);
  });

  it("verweist nur Gäste auf die Einladungskarte, nicht Admins", () => {
    const decision = { allowed: false, reason: "ip", retryAfterSeconds: 300 } as const;
    expect(rateLimitMessage(decision, "guest")).toMatch(/Einladungskarte/);
    const admin = rateLimitMessage(decision, "admin");
    expect(admin).toMatch(/5 Minuten/);
    expect(admin).not.toMatch(/Einladungskarte|Code/);
    expect(rateLimitMessage({ allowed: false, reason: "global", retryAfterSeconds: 300 }, "admin")).not.toMatch(/Brautpaar/);
  });
});

describe("attack economics (docs/SECURITY.md §3)", () => {
  it("50 % chance to hit one of 60 codes needs ~1.15 % of the space", () => {
    const { combinations } = codeEntropyInfo();
    const guesses = guessesForProbability(combinations, 60);
    expect(guesses / combinations).toBeCloseTo(0.0115, 3);
  });

  it("the global block caps a distributed attack at 800 guesses per hour", () => {
    expect(attackHours(800, 1_000_000)).toBe(1);
    expect(attackHours(40, 1)).toBe(1);
  });

  it("a distributed attacker needs at least two days with the current format", () => {
    const { combinations } = codeEntropyInfo();
    expect(attackHours(guessesForProbability(combinations, 60), 10_000)).toBeGreaterThan(48);
  });
});
