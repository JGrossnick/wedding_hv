/**
 * Stresstest Login, Sitzung und Rechte (Phase 3): Schreibweisen, Rate-Limit, Open Redirect,
 * abgelaufene/widerrufene Sitzungen, Gast gegen Admin-Routen/-Actions/-Exporte, fehlende
 * Rechte (Blog/Upload), fremde Beiträge/Fotos, nicht freigegebene Fotos.
 */
import sharp from "sharp";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { captureAction, loginAdmin, replayAction, sessionCookie } from "./attack";
import { createTestHousehold, deleteHousehold, expireSession, query, run, unique } from "./db";
import { CODES, E2E_ADMIN, loginWithCode } from "./fixtures";

const created: number[] = [];
async function household(opts: Partial<Parameters<typeof createTestHousehold>[0]> = {}) {
  const h = await createTestHousehold({ name: unique("Stress-Auth"), guests: ["Gerd"], events: ["Trauung & Feier"], ...opts });
  created.push(h.id);
  return h;
}
test.afterAll(async () => {
  for (const id of created.splice(0)) await deleteHousehold(id);
});

async function newPage(browser: Browser, extraHTTPHeaders?: Record<string, string>): Promise<Page> {
  const ctx = await browser.newContext({ ...test.info().project.use, extraHTTPHeaders });
  return ctx.newPage();
}

/** Eigene (lokal frei wählbare) Test-IP, damit Rate-Limit-Tests andere Tests nicht sperren. */
const testIp = () => `198.51.100.${Math.floor(Math.random() * 250) + 1}`;

test.describe("Login", () => {
  test("viele Schreibweisen desselben Codes funktionieren", async ({ browser }) => {
    const page = await newPage(browser, { "x-real-ip": testIp() });
    for (const variant of [" sonne 10001 ", "Sonne10001", "sonne-10001", "10001 SONNE", "S0NNE-10001", "SONNE–10001", "SONNE_10001", "SONNNE-10001", "sone 10001"]) {
      await page.context().clearCookies();
      await loginWithCode(page, variant);
    }
    await page.context().close();
  });

  test("Rate-Limit: nach 10 Fehlversuchen freundliche Sperre – auch für den richtigen Code; andere IP nicht betroffen", async ({ browser }) => {
    const page = await newPage(browser, { "x-real-ip": testIp() });
    await page.goto("/login");
    const field = page.getByLabel("Dein Code");
    for (let i = 0; i < 10; i++) {
      await field.fill(`FALSCH-${String(i).padStart(5, "0")}`);
      await page.getByRole("button", { name: "Anmelden" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Dieser Code passt leider nicht" })).toBeVisible();
    }
    await field.fill(CODES.familie);
    await page.getByRole("button", { name: "Anmelden" }).click();
    const blocked = page.getByRole("alert").filter({ hasText: "Zu viele Versuche" });
    await expect(blocked).toBeVisible();
    await expect(blocked).toContainText(/Bitte warte (eine Minute|\d+ Minuten)/);
    await expect(page).toHaveURL(/\/login/);
    await page.context().close();

    const other = await newPage(browser, { "x-real-ip": testIp() });
    await loginWithCode(other, CODES.familie);
    await other.context().close();
  });

  for (const evil of ["//evil.example", "https://evil.example", "/\\evil.example", "/%5Cevil.example", "javascript:alert(1)", "/blog/..//evil.example", "///evil.example"]) {
    test(`kein Open Redirect über ?next=${evil}`, async ({ page }) => {
      await page.goto(`/login?next=${encodeURIComponent(evil)}`);
      await page.getByLabel("Dein Code").fill(CODES.familie);
      await page.getByRole("button", { name: "Anmelden" }).click();
      await page.waitForURL((url) => !url.pathname.startsWith("/login"));
      const url = new URL(page.url());
      expect(url.host).toBe(new URL(test.info().project.use.baseURL ?? "http://localhost:3100").host);
      expect(url.pathname).toBe("/");
    });
  }

  // Fehler aus dem Lasttest: EIN Formular-POST ohne JavaScript an /login (falscher Code) brachte
  // den Server in eine Endlosschleife (100 % CPU, keine Antworten mehr) – Ursache: per .bind()
  // gebundene Action mit useActionState. Ohne JS bleibt /login (Suspense) zwar beim Platzhalter,
  // der POST ist aber für jeden ohne Anmeldung erreichbar (DoS).
  test("Login-Formular-POST wie ohne JavaScript: Fehler, Erfolg, ?next – Server bleibt erreichbar", async ({ playwright, baseURL }) => {
    test.setTimeout(60_000);
    const ip = testIp();
    let api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { "x-real-ip": ip } });
    const post = async (code: string, next?: string) => {
      // frischer Kontext je Versuch (ohne Sitzungs-Cookie des vorigen Logins)
      await api.dispose();
      api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { "x-real-ip": ip } });
      const html = await (await api.get(next ? `/login?next=${encodeURIComponent(next)}` : "/login")).text();
      const form = html.split("<form").find((part) => part.includes('name="code"')) ?? "";
      const multipart: Record<string, string> = { code };
      for (const tag of form.slice(0, form.indexOf("</form>")).match(/<input\b[^>]*>/g) ?? []) {
        const name = /\bname="([^"]*)"/.exec(tag)?.[1];
        if (name && /\btype="hidden"/.test(tag)) multipart[name.replace(/&quot;/g, '"')] = (/\bvalue="([^"]*)"/.exec(tag)?.[1] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
      }
      expect(Object.keys(multipart).some((k) => k.startsWith("$ACTION"))).toBe(true);
      return api.post("/login", { multipart, headers: { origin: baseURL ?? "" }, maxRedirects: 0, timeout: 10_000 });
    };
    const wrong = await post("FALSCH-12345");
    expect(wrong.status()).toBe(200);
    expect(await wrong.text()).toContain("Dieser Code passt leider nicht");
    expect((await api.get("/login", { timeout: 5_000 })).status()).toBe(200);

    const ok = await post(CODES.familie, "/blog");
    expect(ok.status()).toBe(303);
    expect(ok.headers().location).toMatch(/^\/blog$/);
    for (const evil of ["//evil.example", "https://evil.example"]) {
      const res = await post(CODES.familie, evil);
      expect(res.headers().location).toBe("/");
    }
    await api.dispose();
  });
});

test.describe("Sitzungen", () => {
  test("abgelaufene Sitzung → Umleitung zum Login, Zusage-Action abgewiesen", async ({ page }) => {
    const h = await household();
    await loginWithCode(page, h.code);
    await page.goto("/zusage");
    await expect(page.getByRole("button", { name: "Antwort speichern" })).toBeVisible();
    await expireSession(await sessionCookie(page.context()));
    await page.getByRole("radio", { name: "Ja, dabei" }).check();
    await page.getByRole("button", { name: "Antwort speichern" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(await query("select 1 from household_responses where household_id = ?", [h.id])).toHaveLength(0);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
  });

  test("Haushalt gelöscht, Sitzung noch aktiv → sofort abgemeldet, keine Daten", async ({ page }) => {
    const h = await household();
    await loginWithCode(page, h.code);
    await deleteHousehold(h.id);
    const res = await page.request.get("/zusage");
    expect(await res.text()).not.toContain("Gerd");
    await page.goto("/zusage");
    await expect(page).toHaveURL(/\/login/);
  });

  test("deaktivierter Admin mit aktiver Sitzung → sofort ausgesperrt", async ({ page }) => {
    await loginAdmin(page);
    try {
      await run("update admins set disabled = 1 where lower(name) = lower(?)", [E2E_ADMIN.name]);
      await page.goto("/admin/gaeste");
      await expect(page).toHaveURL(/\/admin\/login$/);
      const res = await page.request.get("/api/admin/export/gaesteliste.csv");
      expect(res.status()).toBe(401);
    } finally {
      await run("update admins set disabled = 0 where lower(name) = lower(?)", [E2E_ADMIN.name]);
    }
  });
});

test.describe("Rechte", () => {
  const ADMIN_PAGES = [
    "/admin",
    "/admin/gaeste",
    "/admin/gaeste/neu",
    "/admin/gaeste/1",
    "/admin/codes",
    "/admin/codes/druck",
    "/admin/programm",
    "/admin/blog",
    "/admin/blog/neu",
    "/admin/fotos",
    "/admin/inhalte",
    "/admin/inhalte/home",
    "/admin/einstellungen",
    "/admin/einstellungen/datenschutz",
    "/admin/export",
  ];

  test("Gast ruft jede Admin-Seite auf → Admin-Login, keine Codes/Gästedaten im HTML", async ({ page }) => {
    const h = await household();
    await loginWithCode(page, h.code);
    for (const path of ADMIN_PAGES) {
      const html = await (await page.request.get(path)).text();
      for (const secret of [CODES.familie, CODES.oma, "Petra", "Nüsse", "Laktose"]) expect(html, `${path}: ${secret}`).not.toContain(secret);
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/admin\/login$/);
    }
  });

  test("Gast/ohne Sitzung: Export-Routen 403/401", async ({ page, playwright }) => {
    const h = await household();
    await loginWithCode(page, h.code);
    for (const path of ["/api/admin/export/gaesteliste.csv", "/api/admin/export/catering-anonym.csv", "/api/admin/export/backup.json", `/api/admin/export/haushalt/${h.id}`]) {
      expect((await page.request.get(path)).status(), path).toBe(403);
      const anon = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
      expect((await anon.get(path)).status(), path).toBe(401);
      await anon.dispose();
    }
  });

  test("Gast schickt mitgeschnittene Admin-Actions ab → abgewiesen, nichts geändert", async ({ page, browser }) => {
    await loginAdmin(page);
    const name = unique("Replay-Haushalt");
    await page.goto("/admin/gaeste/neu");
    await page.getByLabel("Name der Einladung").fill(name);
    const create = await captureAction(page, () => page.getByRole("button", { name: "Haushalt anlegen" }).click());
    await page.goto("/admin/codes");
    const logoutAll = await captureAction(page, async () => {
      await page.getByRole("button", { name: /Alle Gäste abmelden/ }).click();
      const dialog = page.getByRole("dialog");
      if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /abmelden/i }).last().click();
    });

    const h = await household();
    const guest = await newPage(browser);
    await loginWithCode(guest, h.code);
    const sessionsBefore = await query("select id from sessions where subject_kind = 'household'");
    for (const action of [create, logoutAll]) {
      const res = await replayAction(guest.request, action);
      expect(res.status(), action.url).toBeLessThan(500);
    }
    expect(await query("select id from households where display_name = ?", [name])).toHaveLength(0);
    expect((await query("select id from sessions where subject_kind = 'household'")).length).toBeGreaterThanOrEqual(sessionsBefore.length);
    // Gast ist weiterhin angemeldet (Action hat nichts gelöscht)
    await guest.goto("/zusage");
    await expect(guest).toHaveURL(/\/zusage$/);
    await guest.context().close();
  });

  test("ohne Blog-/Upload-Recht: Seiten gesperrt und mitgeschnittene Actions abgewiesen", async ({ page, browser }) => {
    const writer = await household({ canPost: true, canUpload: true });
    const plain = await household();
    await loginWithCode(page, writer.code);

    // Blog-Action des Berechtigten mitschneiden
    const title = unique("Replay-Beitrag");
    await page.goto("/blog/neu");
    await page.getByLabel("Titel", { exact: true }).fill(title);
    await page.getByLabel("Text", { exact: true }).fill("Hallo");
    const savePost = await captureAction(page, () => page.getByRole("button", { name: "Beitrag speichern" }).click());

    // Upload-Action mitschneiden
    const jpeg = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#a6c" } }).jpeg().toBuffer();
    await page.goto("/fotos/hochladen");
    await page.getByLabel("Fotos auswählen").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: jpeg });
    const upload = await captureAction(page, () => page.getByRole("button", { name: "Hochladen" }).click());

    const guest = await newPage(browser);
    await loginWithCode(guest, plain.code);
    await guest.goto("/blog/neu");
    await expect(guest.getByText("nicht freigeschaltet")).toBeVisible();
    await guest.goto("/fotos/hochladen");
    await expect(guest.getByText(/nicht freigeschaltet/)).toBeVisible();
    const photosBefore = await query("select id from photos");
    for (const action of [savePost, upload]) expect((await replayAction(guest.request, action)).status()).toBeLessThan(500);
    expect(await query("select id from posts where title = ?", [title])).toHaveLength(0);
    expect(await query("select id from photos")).toHaveLength(photosBefore.length);
    await guest.context().close();
  });

  test("Gast bearbeitet fremden Artikel / löscht fremdes Foto per manipulierter ID → abgewiesen", async ({ page, browser }) => {
    const a = await household({ canPost: true, canUpload: true });
    const b = await household({ canPost: true, canUpload: true });

    // B lädt ein Foto hoch und schreibt einen Beitrag
    const pageB = await newPage(browser);
    await loginWithCode(pageB, b.code);
    const jpeg = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#6ac" } }).jpeg().toBuffer();
    await pageB.goto("/fotos/hochladen");
    await pageB.getByLabel("Fotos auswählen").setInputFiles({ name: "b.jpg", mimeType: "image/jpeg", buffer: jpeg });
    await pageB.getByRole("button", { name: "Hochladen" }).click();
    await expect(pageB.getByText(/1 Foto hochgeladen/)).toBeVisible({ timeout: 30_000 });
    const [photoB] = await query<{ id: number }>("select id from photos where uploader_household_id = ?", [b.id]);
    const titleB = unique("Fremder Beitrag");
    await pageB.goto("/blog/neu");
    await pageB.getByLabel("Titel", { exact: true }).fill(titleB);
    await pageB.getByLabel("Text", { exact: true }).fill("Original");
    await pageB.getByRole("button", { name: "Beitrag speichern" }).click();
    await expect(pageB).toHaveURL(/bearbeiten\?gespeichert=1$/);
    const [postB] = await query<{ id: number; slug: string }>("select id, slug from posts where title = ?", [titleB]);
    await pageB.context().close();

    // A: fremde Seiten/Fotos
    await loginWithCode(page, a.code);
    await page.goto(`/blog/${postB.slug}/bearbeiten`);
    await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeVisible();
    for (const path of [`/api/fotos/${photoB.id}`, `/api/fotos/${photoB.id}/thumb`]) {
      expect((await page.request.get(path)).status(), path).toBe(404); // nicht freigegeben, nicht eigenes
    }

    // A schreibt einen eigenen Beitrag und biegt die ID auf den fremden um
    await page.goto("/blog/neu");
    await page.getByLabel("Titel", { exact: true }).fill(unique("Eigener"));
    await page.getByLabel("Text", { exact: true }).fill("Meins");
    await page.getByRole("button", { name: "Beitrag speichern" }).click();
    await expect(page).toHaveURL(/bearbeiten\?gespeichert=1$/);
    // Bearbeiten-Formular (mit verstecktem id-Feld) wird gestreamt – erst danach manipulieren.
    await page.locator('input[name="id"]').first().waitFor({ state: "attached" });
    await page.evaluate((id) => {
      const input = document.querySelector<HTMLInputElement>('input[name="id"]')!;
      input.value = String(id);
    }, postB.id);
    await page.getByLabel("Text", { exact: true }).fill("GEHACKT");
    await page.getByRole("button", { name: "Beitrag speichern" }).click();
    await expect(page.getByText("Dafür fehlt dir leider die Berechtigung.")).toBeVisible();
    const [after] = await query<{ body_md: string }>("select body_md from posts where id = ?", [postB.id]);
    expect(after.body_md).toBe("Original");

    // A lädt ein eigenes Foto hoch und biegt die Lösch-ID auf das fremde Foto um
    await page.goto("/fotos/hochladen");
    await page.getByLabel("Fotos auswählen").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: jpeg });
    await page.getByRole("button", { name: "Hochladen" }).click();
    await expect(page.getByText(/1 Foto hochgeladen/)).toBeVisible({ timeout: 30_000 });
    await page.goto("/fotos");
    await expect(page.getByRole("button", { name: /^Löschen/ }).first()).toBeVisible(); // erst nach dem Streaming manipulieren
    await page.evaluate((id) => {
      for (const input of document.querySelectorAll<HTMLInputElement>('form input[name="id"]')) input.value = String(id);
    }, photoB.id);
    await page.getByRole("button", { name: /^Löschen/ }).first().click();
    const dialog = page.getByRole("dialog");
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /löschen/i }).last().click();
    await expect(page.getByText("Dafür fehlt dir leider die Berechtigung.")).toBeVisible();
    expect(await query("select id from photos where id = ?", [photoB.id])).toHaveLength(1);
    // Eigentümer B sieht sein (nicht freigegebenes) Foto weiterhin
  });
});
