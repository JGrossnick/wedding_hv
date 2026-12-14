import { afterEach, describe, expect, it, vi } from "vitest";
import { databaseConfig } from "@/db/config";

describe("databaseConfig", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("falls back to a local SQLite file", () => {
    vi.stubEnv("TURSO_DATABASE_URL", "");
    vi.stubEnv("DATABASE_URL", "");
    expect(databaseConfig().url).toBe("file:local.db");
  });

  it("prefers Turso when configured", () => {
    vi.stubEnv("TURSO_DATABASE_URL", "libsql://example.turso.io");
    vi.stubEnv("TURSO_AUTH_TOKEN", "token");
    expect(databaseConfig()).toEqual({ url: "libsql://example.turso.io", authToken: "token" });
  });
});
