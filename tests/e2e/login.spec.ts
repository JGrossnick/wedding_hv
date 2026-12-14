import { expect, test } from "@playwright/test";
import { CODES, loginWithCode, logout } from "./fixtures";

test("falscher Code → freundliche Fehlermeldung", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Dein Code").fill("SONNE-99999");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Dieser Code passt leider nicht" })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Dein Code")).toHaveValue("SONNE-99999");
});

test("richtiger Code, kleingeschrieben ohne Bindestrich → Startseite", async ({ page }) => {
  await loginWithCode(page, CODES.familie.toLowerCase().replace("-", ""));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Viviane");
  await expect(page.getByRole("heading", { name: "Euer Programm" })).toBeVisible();
});

test("Rücksprung über ?next nach dem Login", async ({ page }) => {
  await page.goto("/location");
  await expect(page).toHaveURL(/\/login\?next=%2Flocation$/);
  await page.getByLabel("Dein Code").fill(CODES.oma);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/location$/);
});

test("QR-Link /l#code meldet an und entfernt den Code aus der Adresse", async ({ page }) => {
  await page.goto(`/l#${CODES.anna}`);
  await expect(page).toHaveURL(/\/$/);
  expect(page.url()).not.toContain(CODES.anna);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Viviane");
});

test("QR-Link mit ungültigem Code zeigt das Formular mit vorausgefülltem Code", async ({ page }) => {
  await page.goto("/l#FALSCH-1");
  await expect(page.getByLabel("Dein Code")).toHaveValue("FALSCH-1");
  expect(page.url()).not.toContain("FALSCH");
});

test("Logout löscht die Sitzung", async ({ page }) => {
  await loginWithCode(page, CODES.familie);
  await logout(page);
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/zusage");
  await expect(page).toHaveURL(/\/login/);
});

test("Gast hat keinen Zugang zur Verwaltung", async ({ page }) => {
  await loginWithCode(page, CODES.wg);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
});
