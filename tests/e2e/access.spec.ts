import { expect, test } from "@playwright/test";

const GUEST_PAGES = ["/", "/blog", "/blog/willkommen", "/location", "/fotos", "/fotos/hochladen", "/zusage"];

test.describe("ohne Anmeldung (A1)", () => {
  for (const path of GUEST_PAGES) {
    test(`${path} leitet auf /login um`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login(\?next=.*)?$/);
      await expect(page.getByRole("heading", { name: "Schön, dass du da bist" })).toBeVisible();
    });
  }

  test("/admin leitet auf /admin/login um", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login$/);
  });

  test("/api liefert 401 statt Umleitung", async ({ request }) => {
    for (const path of ["/api/fotos/1", "/api/fotos/1/thumb", "/api/irgendwas"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(401);
    }
  });

  test("Datenschutz und Impressum sind öffentlich", async ({ page }) => {
    await page.goto("/datenschutz");
    await expect(page.getByRole("heading", { level: 1, name: "Datenschutzerklärung" })).toBeVisible();
    await page.goto("/impressum");
    await expect(page.getByRole("heading", { level: 1, name: "Impressum" })).toBeVisible();
  });

  test("gefälschtes Cookie: keine Inhalte aus der DB, Umleitung auf /login", async ({ page, request }) => {
    const fake = "A".repeat(43);
    const res = await request.get("/", { headers: { cookie: `__Host-hv_session=${fake}; hv_session=${fake}` } });
    const html = await res.text();
    for (const secret of ["Viviane", "Hannes", "Petra", "Standesamt", "Musterstraße"]) {
      expect(html, secret).not.toContain(secret);
    }
    await page.setExtraHTTPHeaders({ cookie: `__Host-hv_session=${fake}` });
    await page.goto("/zusage");
    await expect(page).toHaveURL(/\/login/);
  });
});
