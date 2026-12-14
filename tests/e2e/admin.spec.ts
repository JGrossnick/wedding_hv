import { expect, test, type Page } from "@playwright/test";
import { E2E_ADMIN, E2E_SETUP_TOKEN } from "./fixtures";

async function adminLogout(page: Page) {
  const menu = page.getByRole("button", { name: /Menü/ });
  const logoutButton = page.getByRole("button", { name: "Abmelden" });
  // Mobil: Menü erst öffnen (erneut versuchen, falls die Seite noch hydriert).
  await expect(async () => {
    if (!(await logoutButton.isVisible()) && (await menu.isVisible())) await menu.click();
    await expect(logoutButton).toBeVisible({ timeout: 1000 });
  }).toPass();
  await logoutButton.click();
}

test("Erst-Einrichtung, danach gesperrt; Admin-Login mit Name + Passwort", async ({ page }) => {
  await page.goto("/admin/setup");
  const heading = page.getByRole("heading", {
    level: 1,
    name: /Website einrichten|Seite nicht gefunden/,
  });
  await expect(heading).toBeVisible();

  if ((await heading.textContent())?.includes("einrichten")) {
    // Falscher Einrichtungs-Code
    await page.getByLabel("Einrichtungs-Code").fill("falsch");
    await page.getByLabel("Dein Name").fill(E2E_ADMIN.name);
    await page.getByLabel("Passwort", { exact: true }).fill(E2E_ADMIN.password);
    await page.getByLabel("Passwort wiederholen").fill(E2E_ADMIN.password);
    await page.getByRole("button", { name: "Konto anlegen" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Einrichtungs-Code stimmt nicht" })).toBeVisible();

    await page.getByLabel("Einrichtungs-Code").fill(E2E_SETUP_TOKEN);
    await page.getByLabel("Passwort", { exact: true }).fill(E2E_ADMIN.password);
    await page.getByLabel("Passwort wiederholen").fill(E2E_ADMIN.password);
    await page.getByRole("button", { name: "Konto anlegen" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: `Hallo ${E2E_ADMIN.name}!` })).toBeVisible();
    await adminLogout(page);
    await expect(page).toHaveURL(/\/admin\/login$/);
  }

  // Setup ist jetzt gesperrt
  await page.goto("/admin/setup");
  await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();

  // Login: Name case-insensitiv
  await page.goto("/admin/login");
  await page.getByLabel("Name").fill(E2E_ADMIN.name.toLowerCase());
  await page.getByLabel("Passwort").fill("falsches Passwort!!");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Name oder Passwort stimmt nicht." })).toBeVisible();
  await page.getByLabel("Passwort").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  // Admin sieht die Gästeseite mit Link zur Verwaltung, aber keine eigene Zusage
  await page.goto("/zusage");
  await expect(page.getByText("Du bist als Admin angemeldet")).toBeVisible();

  await page.goto("/admin");
  await adminLogout(page);
  await expect(page).toHaveURL(/\/admin\/login$/);
});
