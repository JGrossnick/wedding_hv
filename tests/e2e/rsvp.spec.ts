import { expect, test, type Page } from "@playwright/test";
import { CODES, loginWithCode } from "./fixtures";

const SUCCESS = "Danke! Deine Antwort ist gespeichert.";

/** Wählt in jeder Zusage-Gruppe (fieldset) einer Person die gewünschte Antwort. */
async function answerAll(page: Page, answer: "Ja, dabei" | "Leider nicht") {
  const groups = page.getByRole("group");
  const n = await groups.count();
  for (let i = 0; i < n; i++) await groups.nth(i).getByRole("radio", { name: answer }).check();
}

test("Zusage abgeben und ändern (inkl. Allergie-Einwilligung)", async ({ page }) => {
  await loginWithCode(page, CODES.familie);
  await page.goto("/zusage");
  await expect(page.getByRole("region", { name: "Petra Beispiel" })).toBeVisible();

  await answerAll(page, "Ja, dabei");
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText(SUCCESS)).toBeVisible();

  // Ändern: Thomas sagt den Brunch ab, Petra trägt eine Allergie ein – ohne Einwilligung → Fehler.
  const thomas = page.getByRole("region", { name: "Thomas Beispiel" });
  await thomas.getByRole("group", { name: /Brunch/ }).getByRole("radio", { name: "Leider nicht" }).check();
  const petra = page.getByRole("region", { name: "Petra Beispiel" });
  await petra.getByLabel(/Allergien/).fill("Nüsse");
  const consent = page.getByRole("checkbox", { name: /Allergien und Unverträglichkeiten/ });
  await consent.uncheck();
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText("Bitte bestätige die Einwilligung")).toBeVisible();
  await expect(petra.getByLabel(/Allergien/)).toHaveValue("Nüsse"); // Eingaben bleiben erhalten

  await consent.check();
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText(SUCCESS)).toBeVisible();

  // Neu laden: gespeicherter Stand
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Thomas Beispiel" }).getByRole("group", { name: /Brunch/ }).getByRole("radio", { name: "Leider nicht" }),
  ).toBeChecked();
  await expect(page.getByRole("region", { name: "Petra Beispiel" }).getByLabel(/Allergien/)).toHaveValue("Nüsse");

  // Startseite zeigt den Status
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Eure Antwort" })).toBeVisible();
  await expect(page.getByText("Brunch: Kommt nicht")).toBeVisible();
});

test("Begleitperson hinzufügen (bis zum Maximum) und wieder entfernen", async ({ page }) => {
  await loginWithCode(page, CODES.ben);
  await page.goto("/zusage");
  await page.getByRole("button", { name: "Begleitperson hinzufügen" }).click();
  const neu = page.getByRole("region", { name: "Neue Begleitperson 1" });
  await expect(neu.getByLabel("Vorname")).toBeFocused();
  await neu.getByLabel("Vorname").fill("Clara");
  await expect(page.getByRole("button", { name: "Begleitperson hinzufügen" })).toBeDisabled();
  await answerAll(page, "Ja, dabei");
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText(SUCCESS)).toBeVisible();

  const clara = page.getByRole("region", { name: "Clara" });
  await expect(clara).toBeVisible();
  await expect(page.getByRole("button", { name: "Begleitperson hinzufügen" })).toBeDisabled();

  await clara.getByRole("button", { name: /Entfernen/ }).click();
  await expect(page.getByText("wird beim Speichern entfernt")).toBeVisible();
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText(SUCCESS)).toBeVisible();
  await expect(page.getByRole("region", { name: "Clara" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Begleitperson hinzufügen" })).toBeEnabled();
});

test("gleichzeitige Änderung von zwei Geräten → Hinweis statt Überschreiben", async ({ browser }) => {
  const a = await browser.newPage();
  const b = await browser.newPage();
  for (const p of [a, b]) {
    await loginWithCode(p, CODES.oma);
    await p.goto("/zusage");
    // Seed enthält eine Allergie → Einwilligung des Haushalts ist Pflicht.
    await p.getByRole("checkbox", { name: /Allergien und Unverträglichkeiten/ }).check();
  }
  await answerAll(a, "Ja, dabei");
  await a.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(a.getByText(SUCCESS)).toBeVisible();

  await answerAll(b, "Leider nicht");
  await b.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(b.getByText("Neuer Stand geladen")).toBeVisible();
  // B sieht jetzt den Stand von A
  await expect(b.getByRole("radio", { name: "Ja, dabei" }).first()).toBeChecked();
  // Erneutes Speichern klappt
  await answerAll(b, "Ja, dabei");
  await b.getByRole("checkbox", { name: /Allergien und Unverträglichkeiten/ }).check();
  await b.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(b.getByText(SUCCESS)).toBeVisible();
  await a.close();
  await b.close();
});
