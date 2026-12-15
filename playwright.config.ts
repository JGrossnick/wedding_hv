import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * Testwert für /admin/setup (kein echtes Secret; in Production ≥ 32 Zeichen nötig).
 * Muss mit tests/e2e/fixtures.ts übereinstimmen.
 */
export const E2E_SETUP_TOKEN = "e2e-setup-token-not-for-production-0000";

/** Frische Test-DB → Migrationen → Seed mit festen Codes → Build → Start. */
const DB = process.env.E2E_DB ?? "e2e.db";
const prepare = [
  `rm -f ${DB} ${DB}-journal ${DB}-wal ${DB}-shm`,
  "npx tsx --env-file-if-exists=.env.local scripts/migrate.ts",
  "SEED_FIXED_CODES=1 npx tsx --env-file-if-exists=.env.local scripts/seed.ts",
  "npm run build",
  `npx next start -p ${PORT}`,
].join(" && ");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  // Eine gemeinsame Test-DB: Tests laufen nacheinander (keine Versionskonflikte zwischen Projekten).
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "de-DE",
    // Optional: use a preinstalled Chromium (e.g. in sandboxed environments).
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: prepare,
    port: PORT,
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    env: { DATABASE_URL: `file:${DB}`, ADMIN_SETUP_TOKEN: E2E_SETUP_TOKEN },
  },
});
