/**
 * Stresstest Admin (Phase 3): gleichzeitige Bearbeitung (Versionskonflikt), Einladung entfernen
 * löscht Zusagen, Haushalt löschen meldet Gäste ab, Selbst-Deaktivierung per manipulierter ID.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { loginAdmin } from "./attack";
import { createTestHousehold, deleteHousehold, eventId, query, unique } from "./db";
import { E2E_ADMIN, loginWithCode } from "./fixtures";

const created: number[] = [];
test.afterAll(async () => {
  for (const id of created.splice(0)) await deleteHousehold(id);
});

async function newPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext(test.info().project.use);
  return ctx.newPage();
}

test("zwei Admins bearbeiten denselben Haushalt gleichzeitig → zweiter bekommt Konflikt, nichts überschrieben", async ({ page, browser }) => {
  const h = await createTestHousehold({ name: unique("Konflikt"), guests: ["Ida"], events: ["Trauung & Feier"] });
  created.push(h.id);
  await loginAdmin(page);
  const second = await newPage(browser);
  await loginAdmin(second);
  for (const p of [page, second]) await p.goto(`/admin/gaeste/${h.id}`);

  const first = unique("Erster Stand");
  await page.getByLabel("Name der Einladung").fill(first);
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page.getByText("Gespeichert.", { exact: true })).toBeVisible();
  // Meldung bleibt stehen, auch nachdem der neue Stand geladen wurde
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Gespeichert.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Name der Einladung")).toHaveValue(first);

  await second.getByLabel("Name der Einladung").fill(unique("Zweiter Stand"));
  await second.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(second.getByText(/Jemand anderes hat diesen Eintrag gerade geändert/)).toBeVisible();
  await second.waitForLoadState("networkidle");
  await expect(second.getByText(/Jemand anderes hat diesen Eintrag gerade geändert/)).toBeVisible();
  await expect(second.getByLabel("Name der Einladung")).toHaveValue(first); // aktueller Stand geladen
  const [row] = await query<{ display_name: string }>("select display_name from households where id = ?", [h.id]);
  expect(row.display_name).toBe(first);
  await second.context().close();
});

test("Einladung entfernen löscht die Zusagen dazu; Gast sieht den Punkt nicht mehr", async ({ page, browser }) => {
  const h = await createTestHousehold({ name: unique("Einladung"), guests: ["Jan"], events: ["Trauung & Feier", "Brunch"] });
  created.push(h.id);
  const brunch = await eventId("Brunch");

  const guest = await newPage(browser);
  await loginWithCode(guest, h.code);
  await guest.goto("/zusage");
  await expect(guest.getByRole("button", { name: "Antwort speichern" })).toBeVisible();
  const groups = guest.getByRole("group");
  for (let i = 0; i < (await groups.count()); i++) await groups.nth(i).getByRole("radio", { name: "Ja, dabei" }).check();
  await guest.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(guest.getByText("Danke! Deine Antwort ist gespeichert.")).toBeVisible();
  expect(await query("select 1 from rsvps where guest_id = ?", [h.guestIds[0]])).toHaveLength(2);

  await loginAdmin(page);
  await page.goto(`/admin/gaeste/${h.id}`);
  await page.getByRole("checkbox", { name: /Brunch/ }).uncheck();
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page.getByText("Gespeichert.", { exact: true })).toBeVisible();
  expect(await query("select 1 from rsvps where guest_id = ? and event_id = ?", [h.guestIds[0], brunch])).toHaveLength(0);
  expect(await query("select 1 from rsvps where guest_id = ?", [h.guestIds[0]])).toHaveLength(1);

  await guest.goto("/zusage");
  await expect(guest.getByRole("group", { name: /Brunch/ })).toHaveCount(0);
  await expect(guest.getByRole("group", { name: /Trauung/ })).toHaveCount(1);
  await guest.context().close();
});

test("Haushalt löschen: Personen, Zusagen und Sitzungen weg – Gast sofort abgemeldet", async ({ page, browser }) => {
  const h = await createTestHousehold({ name: unique("Löschen"), guests: ["Kim"], events: ["Trauung & Feier"] });
  const guest = await newPage(browser);
  await loginWithCode(guest, h.code);
  await loginAdmin(page);
  await page.goto(`/admin/gaeste/${h.id}`);
  await page.getByRole("button", { name: "Haushalt löschen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page).toHaveURL(/\/admin\/gaeste\?geloescht=1$/);
  for (const table of ["households where id = ?", "guests where household_id = ?", "sessions where household_id = ?", "household_events where household_id = ?"]) {
    expect(await query(`select 1 from ${table}`, [h.id]), table).toHaveLength(0);
  }
  await guest.goto("/");
  await expect(guest).toHaveURL(/\/login/);
  await guest.context().close();
});

test("Admin kann sich nicht selbst deaktivieren – auch nicht per manipulierter ID", async ({ page }) => {
  await loginAdmin(page);
  const [self] = await query<{ id: number }>("select id from admins where lower(name) = lower(?)", [E2E_ADMIN.name]);
  // Zweiten Admin anlegen (falls noch nicht vorhanden), damit es einen „Deaktivieren“-Knopf gibt.
  const helper = `Stresstest Hilfsadmin ${test.info().project.name}`;
  const deactivate = new RegExp(`^Deaktivieren\\s*:\\s*${helper}$`);
  await page.goto("/admin/einstellungen");
  if ((await query("select 1 from admins where name = ?", [helper])).length === 0) {
    const form = page.locator("form", { has: page.getByRole("button", { name: /Admin anlegen/ }) });
    await form.getByLabel("Name", { exact: true }).fill(helper);
    await form.getByLabel("Passwort", { exact: true }).fill("ein langes Hilfsadmin-Passwort");
    await form.getByLabel("Passwort wiederholen").fill("ein langes Hilfsadmin-Passwort");
    await form.getByRole("button", { name: /Admin anlegen/ }).click();
    await expect(page.getByRole("button", { name: deactivate })).toBeVisible();
  }
  await page.getByRole("button", { name: deactivate }).click();
  const dialog = page.getByRole("dialog", { name: `${helper} deaktivieren?` });
  await dialog.locator('input[name="id"]').evaluate((el: HTMLInputElement, id) => (el.value = String(id)), self.id);
  await dialog.getByRole("button", { name: "Deaktivieren" }).click();
  await expect(dialog.getByText("Du kannst dich nicht selbst deaktivieren.")).toBeVisible();
  const [row] = await query<{ disabled: number }>("select disabled from admins where id = ?", [self.id]);
  expect(Number(row.disabled)).toBe(0);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin$/);
});

test("Blogbeitrag bearbeiten: Erfolgsmeldung bleibt nach dem Neuladen sichtbar", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/admin/blog/neu");
  const title = unique("Meldung bleibt");
  await page.getByLabel("Titel", { exact: true }).fill(title);
  await page.getByLabel("Text", { exact: true }).fill("Erste Fassung");
  await page.getByRole("button", { name: "Beitrag speichern" }).click();
  await expect(page).toHaveURL(/\/admin\/blog\/\d+\?gespeichert=1$/);
  await page.getByLabel("Text", { exact: true }).fill("Zweite Fassung");
  await page.getByRole("button", { name: "Beitrag speichern" }).click();
  await expect(page.getByText("Als Entwurf gespeichert.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Als Entwurf gespeichert.")).toBeVisible();
  await expect(page.getByLabel("Text", { exact: true })).toHaveValue("Zweite Fassung");
  const [post] = await query<{ id: number }>("select id from posts where title = ?", [title]);
  await page.getByRole("button", { name: "Beitrag löschen" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(page).toHaveURL(/geloescht=1/);
  expect(await query("select 1 from posts where id = ?", [post.id])).toHaveLength(0);
});
