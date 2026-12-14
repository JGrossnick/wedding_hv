import { expect, test, type Page } from "@playwright/test";
import { CODES, E2E_ADMIN, E2E_SETUP_TOKEN, loginWithCode } from "./fixtures";

/** Als Admin anmelden; legt den Admin bei frischer DB über /admin/setup an (unabhängig von der Testreihenfolge). */
async function loginAdmin(page: Page) {
  await page.goto("/admin/setup");
  const heading = page.getByRole("heading", { level: 1, name: /Website einrichten|Seite nicht gefunden/ });
  await expect(heading).toBeVisible();
  if ((await heading.textContent())?.includes("einrichten")) {
    await page.getByLabel("Einrichtungs-Code").fill(E2E_SETUP_TOKEN);
    await page.getByLabel("Dein Name").fill(E2E_ADMIN.name);
    await page.getByLabel("Passwort", { exact: true }).fill(E2E_ADMIN.password);
    await page.getByLabel("Passwort wiederholen").fill(E2E_ADMIN.password);
    await page.getByRole("button", { name: "Konto anlegen" }).click();
  } else {
    await page.goto("/admin/login");
    await page.getByLabel("Name").fill(E2E_ADMIN.name);
    await page.getByLabel("Passwort").fill(E2E_ADMIN.password);
    await page.getByRole("button", { name: "Anmelden" }).click();
  }
  await expect(page).toHaveURL(/\/admin$/);
}

const EXPORT = "/api/admin/export/catering-namentlich.csv";

test.describe("Export-Downloads: Zugriffsschutz", () => {
  test("ohne Sitzung → 401", async ({ request }) => {
    for (const path of [EXPORT, "/api/admin/export/backup.json", "/api/admin/export/haushalt/1"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(401);
      expect(await res.text()).not.toContain("Jonas");
    }
  });

  test("mit Gast-Sitzung → 403", async ({ page }) => {
    await loginWithCode(page, CODES.anna);
    for (const path of [EXPORT, "/api/admin/export/gaesteliste.csv", "/api/admin/export/haushalt/1"]) {
      const res = await page.request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(403);
      expect(res.headers()["cache-control"]).toBe("no-store");
      expect(await res.text()).not.toContain("Erdnüsse");
    }
  });
});

test("Admin: Dashboard mit Seed-Daten und Export-Downloads", async ({ page }) => {
  await loginAdmin(page);

  // Dashboard
  await expect(page.getByRole("heading", { level: 1, name: `Hallo ${E2E_ADMIN.name}!` })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Rücklauf" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Trauung & Feier" }).first()).toBeVisible();
  const allergyTable = page.getByRole("table", { name: /Allergien und Unverträglichkeiten zugesagter Gäste/ });
  await expect(allergyTable.getByRole("rowheader", { name: /Jonas Begleiter/ })).toBeVisible();
  await expect(allergyTable).toContainText("Erdnüsse");
  // Offene Haushalte verlinken auf die Bearbeitung (andere Tests können inzwischen geantwortet haben)
  const openTable = page.getByRole("table", { name: /Haushalte ohne vollständige Antwort/ });
  if (await openTable.isVisible()) {
    await expect(openTable.getByRole("link").first()).toHaveAttribute("href", /\/admin\/gaeste\?haushalt=\d+$/);
  } else {
    await expect(page.getByText("Alle eingeladenen Haushalte haben geantwortet.")).toBeVisible();
  }
  await expect(page.getByRole("table", { name: /Essenswünsche für Trauung & Feier/ })).toBeVisible();

  // Export-Seite erklärt die Dateien
  await page.goto("/admin/export");
  await expect(page.getByRole("heading", { level: 1, name: "Export" })).toBeVisible();
  for (const name of ["Gästeliste", "Catering mit Namen", "Catering anonym", "Komplette Sicherung"]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }

  // Download mit Admin-Sitzung: CSV mit BOM, Semikolon, richtige Zeilen
  const res = await page.request.get(EXPORT);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="catering-namentlich-\d{4}-\d{2}-\d{2}\.csv"/);
  const body = await res.body();
  expect([...body.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const csv = body.toString("utf8").slice(1);
  const lines = csv.trimEnd().split("\r\n");
  expect(lines[0]).toBe("Programmpunkt;Haushalt;Vorname;Nachname;Kind;Essen;Allergien/Unverträglichkeiten");
  expect(lines).toContain("Trauung & Feier;Anna Muster mit Begleitung;Jonas;Begleiter;nein;Vegan;Erdnüsse");

  const anon = await (await page.request.get("/api/admin/export/catering-anonym.csv")).text();
  expect(anon).toContain("Trauung & Feier;Allergie;Erdnüsse;1;0;1");
  expect(anon).not.toContain("Jonas");

  const backup = await (await page.request.get("/api/admin/export/backup.json")).json();
  expect(backup.format).toBe("wedding_hv-backup");
  expect(Object.keys(backup.tables)).not.toContain("sessions");
  expect(Object.keys(backup.tables)).not.toContain("login_attempts");
  for (const row of [...backup.tables.admins, ...backup.tables.households]) {
    for (const key of ["passwordHash", "codeHash", "encryptedCode"]) expect(row).not.toHaveProperty(key);
  }

  // Download über den Link der Seite
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "gaesteliste.csv herunterladen" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^gaesteliste-\d{4}-\d{2}-\d{2}\.csv$/);

  // Export landet im Audit-Log (Dashboard „Letzte Änderungen“)
  await page.goto("/admin");
  await expect(page.getByRole("region", { name: "Letzte Änderungen" })).toContainText("Export heruntergeladen");
});

test("Admin: Löschfristen-Seite zeigt Stichtage und verlangt Bestätigung", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/admin/einstellungen/datenschutz");
  await expect(page.getByRole("heading", { level: 1, name: "Datenschutz & Löschfristen" })).toBeVisible();
  await expect(page.getByText("Fällig ab 18.12.2027")).toBeVisible();
  await expect(page.getByText("Fällig ab 18.09.2028")).toBeVisible();
  // Ohne Bestätigung wird nichts gelöscht
  await page.getByRole("button", { name: "Planungsdaten endgültig löschen" }).click();
  await expect(page.getByText("Bitte tippe genau „LÖSCHEN“ ein.")).toBeVisible();
  await expect(page.getByText("Bitte bestätige, dass du vorher eine Sicherung heruntergeladen hast.")).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByRole("table", { name: /Allergien und Unverträglichkeiten zugesagter Gäste/ })).toContainText("Erdnüsse");
});
