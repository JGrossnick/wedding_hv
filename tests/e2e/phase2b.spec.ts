import sharp from "sharp";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { CODES, E2E_ADMIN, E2E_SETUP_TOKEN, loginWithCode } from "./fixtures";

/** Als Admin anmelden; legt den Admin bei frischer DB über /admin/setup an. */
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

/** Zweite, unabhängige Sitzung (eigene Cookies) mit den Geräte-Einstellungen des Projekts. */
async function newPage(browser: Browser) {
  const ctx = await browser.newContext(test.info().project.use);
  return ctx.newPage();
}

const unique = (label: string) => `${label} ${test.info().project.name} ${Date.now().toString(36)}`;

/** Legt im Admin einen Haushalt an und liefert ID + Code (aus der Admin-Ansicht). */
async function createHousehold(page: Page, name: string) {
  await page.goto("/admin/gaeste/neu");
  await page.getByLabel("Name der Einladung").fill(name);
  await page.getByRole("button", { name: "Haushalt anlegen" }).click();
  await expect(page).toHaveURL(/\/admin\/gaeste\/\d+\?neu=1$/);
  const id = Number(/gaeste\/(\d+)/.exec(page.url())![1]);
  const code = (await page.getByTestId("household-code").textContent())!.trim();
  expect(code).toMatch(/^[A-Z]+-\d{5}$/);
  return { id, code };
}

test("Admin legt Haushalt an → Gast meldet sich mit dem Code an", async ({ page, browser }) => {
  await loginAdmin(page);
  const name = unique("Familie E2E");
  const { code } = await createHousehold(page, name);

  // Person hinzufügen
  const form = page.locator("#new-guest-form");
  await form.getByLabel("Vorname").fill("Erik");
  await form.getByLabel("Nachname").fill("Endzwei");
  await page.getByRole("button", { name: "Person hinzufügen" }).click();
  await expect(page.getByText("Erik wurde hinzugefügt.")).toBeVisible();
  await expect(page.getByRole("form", { name: "Erik Endzwei bearbeiten" })).toBeVisible();

  // Liste + Suche
  await page.goto(`/admin/gaeste?q=${encodeURIComponent("Endzwei")}`);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();

  const guest = await newPage(browser);
  await loginWithCode(guest, code);
  await expect(guest.getByRole("heading", { level: 1 })).toBeVisible();
  await guest.context().close();
});

test("Code neu erzeugen → alter Code ungültig, alte Sitzung abgemeldet", async ({ page, browser }) => {
  await loginAdmin(page);
  const name = unique("Regenerieren");
  const { id, code } = await createHousehold(page, name);

  const guest = await newPage(browser);
  await loginWithCode(guest, code);

  await page.goto("/admin/codes");
  await expect(page.getByTestId(`code-${id}`)).toHaveText(code);
  await page.getByRole("button", { name: `Neuer Code für ${name}` }).click();
  const dialog = page.getByRole("dialog", { name: /Neuen Code/ });
  await expect(dialog.getByText("Die alte Einladung funktioniert danach nicht mehr")).toBeVisible();
  await dialog.getByRole("button", { name: "Ja, neuen Code erzeugen" }).click();
  await expect(page.getByText("Neuer Code erzeugt.")).toBeVisible();
  await expect(page.getByTestId(`code-${id}`)).not.toHaveText(code);
  const fresh = (await page.getByTestId(`code-${id}`).textContent())!.trim();

  // Alte Sitzung ist abgemeldet
  await guest.goto("/zusage");
  await expect(guest).toHaveURL(/\/login/);
  // Alter Code funktioniert nicht mehr
  await guest.goto("/login");
  await guest.getByLabel("Dein Code").fill(code);
  await guest.getByRole("button", { name: "Anmelden" }).click();
  await expect(guest.getByRole("alert").filter({ hasText: "Dieser Code passt leider nicht" })).toBeVisible();
  // Neuer Code funktioniert
  await loginWithCode(guest, fresh);
  await guest.context().close();
});

test("Gast mit Schreibrecht schreibt einen Blogbeitrag (mit Vorschau)", async ({ page }) => {
  const title = unique("Grüße von der WG");
  await loginWithCode(page, CODES.wg);
  await page.goto("/blog");
  await page.getByRole("link", { name: "Neuer Beitrag" }).click();
  await expect(page).toHaveURL(/\/blog\/neu$/);
  await page.getByLabel("Titel", { exact: true }).fill(title);
  await page.getByLabel("Text", { exact: true }).fill("Wir freuen uns **riesig**!\n\n<script>alert(1)</script>");
  await page.getByRole("button", { name: "Vorschau" }).click();
  await expect(page.locator("strong", { hasText: "riesig" })).toBeVisible();
  await page.getByRole("button", { name: "Schreiben" }).click();
  await page.getByRole("radio", { name: /Veröffentlichen/ }).check();
  await page.getByRole("button", { name: "Beitrag speichern" }).click();
  await expect(page).toHaveURL(/\/blog\/[a-z0-9-]+\/bearbeiten\?gespeichert=1$/);
  await expect(page.getByText("Dein Beitrag ist gespeichert.")).toBeVisible();

  await page.goto("/blog");
  // „Deine Beiträge“ verlinkt auf den Editor, die Karten auf den Artikel.
  await expect(page.getByRole("link", { name: `${title} bearbeiten` })).toBeVisible();
  await page.locator('a[href^="/blog/"]:not([href$="/bearbeiten"])', { hasText: title }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.locator("strong", { hasText: "riesig" })).toBeVisible();
  const articleUrl = page.url();

  // Autor:in sieht auf der Detailseite einen Bearbeiten-Link zum eigenen Beitrag.
  await page.getByRole("link", { name: "Beitrag bearbeiten" }).click();
  await expect(page).toHaveURL(/\/blog\/[a-z0-9-]+\/bearbeiten$/);
  await expect(page.getByLabel("Titel", { exact: true })).toHaveValue(title);

  // Gast ohne Schreibrecht: kein Editor, kein Bearbeiten-Link
  await page.context().clearCookies();
  await loginWithCode(page, CODES.oma);
  await page.goto(articleUrl);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole("link", { name: "Beitrag bearbeiten" })).toHaveCount(0);
  await page.goto("/blog/neu");
  await expect(page.getByText("nicht freigeschaltet")).toBeVisible();
});

test("Gast lädt Foto hoch → Admin gibt frei → Foto in der Galerie", async ({ page, browser }) => {
  const caption = unique("Tanzfläche");
  const jpeg = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: { r: 190, g: 140, b: 160 } } })
    .jpeg({ quality: 85 })
    .withExif({ IFD0: { Artist: "Geheimer Name" } })
    .toBuffer();

  await loginWithCode(page, CODES.wg);
  await page.goto("/fotos/hochladen");
  await page.getByLabel("Fotos auswählen").setInputFiles({ name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await page.getByLabel("Bildunterschrift").fill(caption);
  await page.getByRole("button", { name: "Hochladen" }).click();
  await expect(page.getByText("Hochgeladen – wartet auf Freigabe.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/1 Foto hochgeladen/)).toBeVisible();

  // Noch nicht in der Galerie, aber unter „Deine Fotos“
  await page.goto("/fotos");
  await expect(page.getByRole("list", { name: "Freigegebene Fotos" }).getByRole("img", { name: caption })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Deine Fotos" }).getByRole("img", { name: caption })).toBeVisible();

  const admin = await newPage(browser);
  await loginAdmin(admin);
  await admin.goto("/admin/fotos?status=ausstehend");
  const card = admin.getByRole("listitem").filter({ has: admin.getByRole("img", { name: caption }) });
  await card.getByRole("button", { name: /^Freigeben/ }).click();
  await expect(card).toHaveCount(0);
  await admin.context().close();

  await page.goto("/fotos");
  const img = page.getByRole("list", { name: "Freigegebene Fotos" }).getByRole("img", { name: caption });
  await expect(img).toBeVisible();
  const src = await img.getAttribute("src");
  const res = await page.request.get(src!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/webp");
  expect(res.headers()["cache-control"]).toContain("private");
  expect((await res.body()).includes(Buffer.from("Geheimer Name"))).toBe(false);
});

test("Druckansicht rendert QR-Codes", async ({ page }) => {
  await loginAdmin(page);
  await page.goto("/admin/codes/druck");
  await expect(page.getByRole("heading", { level: 1, name: /Druckbogen/ })).toBeVisible();
  const qr = page.getByRole("img", { name: /QR-Code zum Anmelden für/ });
  expect(await qr.count()).toBeGreaterThanOrEqual(5);
  expect(await qr.first().getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
  await expect(page.getByTestId("print-code").first()).toHaveText(/^[A-Z]+-\d{5}$/);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Drucken" })).toBeHidden();
});
