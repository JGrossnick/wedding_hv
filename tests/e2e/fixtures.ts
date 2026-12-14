import { expect, type Page } from "@playwright/test";

/** Feste Test-Codes aus `SEED_FIXED_CODES=1` (scripts/seed.ts) – nur für die E2E-Datenbank. */
export const CODES = {
  familie: "SONNE-10001", // Petra, Thomas, Kind Lena; Kinder erlaubt; 3 Programmpunkte
  anna: "BLUME-20002",
  wg: "STERN-30003", // darf bloggen + hochladen
  oma: "WOLKE-40004", // nur Feier
  ben: "APFEL-50005", // 1 Begleitperson erlaubt, nur Feier
} as const;

/** Muss mit playwright.config.ts übereinstimmen (Testwert, kein Secret). */
export const E2E_SETUP_TOKEN = "e2e-setup-token-not-for-production-0000";
export const E2E_ADMIN = { name: "E2E Admin", password: "ein sehr langes E2E-Passwort" };

export async function loginWithCode(page: Page, code: string) {
  await page.goto("/login");
  await page.getByLabel("Dein Code").fill(code);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Abmelden – auf dem Handy liegt der Button im ausklappbaren Menü. */
export async function logout(page: Page) {
  const menu = page.getByRole("button", { name: "Menü" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Abmelden" }).click();
}
