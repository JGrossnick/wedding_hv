/**
 * Hilfen für Missbrauchstests: Admin-Login, Server-Action-Aufrufe mitschneiden und mit einer
 * ANDEREN Sitzung erneut abschicken (wie ein Angreifer, der den POST nachbaut).
 */
import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { E2E_ADMIN, E2E_SETUP_TOKEN } from "./fixtures";

/** Als Admin anmelden; legt den Admin bei frischer DB über /admin/setup an. */
export async function loginAdmin(page: Page) {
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

export type CapturedAction = { url: string; headers: Record<string, string>; body: Buffer };

/**
 * Führt `trigger` aus und fängt den ersten Server-Action-POST ab – er wird NICHT an den Server
 * geschickt (abort), sondern zurückgegeben.
 */
export async function captureAction(page: Page, trigger: () => Promise<void>): Promise<CapturedAction> {
  let captured: CapturedAction | null = null;
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (!captured && req.method() === "POST" && req.headers()["next-action"]) {
      captured = { url: req.url(), headers: req.headers(), body: req.postDataBuffer() ?? Buffer.alloc(0) };
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await trigger();
  await expect.poll(() => captured !== null, { message: "Server Action wurde nicht ausgelöst" }).toBe(true);
  await page.unroute("**/*");
  return captured!;
}

/** Schickt einen mitgeschnittenen Action-POST mit den Cookies von `request` erneut ab. */
export async function replayAction(request: APIRequestContext, action: CapturedAction) {
  const pick = ["next-action", "content-type", "origin", "accept", "next-router-state-tree"];
  const headers = Object.fromEntries(pick.filter((h) => action.headers[h]).map((h) => [h, action.headers[h]]));
  return request.post(action.url, { headers, data: action.body, maxRedirects: 0 });
}

/** Wert des Sitzungs-Cookies (Name je nach Umgebung mit `__Host-`). */
export async function sessionCookie(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find((c) => c.name.endsWith("hv_session"));
  if (!cookie) throw new Error("kein Sitzungs-Cookie");
  return cookie.value;
}
