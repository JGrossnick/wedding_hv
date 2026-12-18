/**
 * Fehlerbericht: Auf dem iPhone (Chrome, ebenso Safari – beide nutzen WebKit) schließt sich das
 * Handy-Menü beim Tippen auf einen Eintrag, ohne zu navigieren.
 *
 * Ursache: WebKit auf iOS fokussiert Links beim Antippen nicht. Beim Antippen verliert das
 * fokussierte Element im Menü den Fokus mit `relatedTarget = null`; das Menü hielt das für
 * „Fokus hat das Menü verlassen“ und schloss sich noch vor dem Klick.
 * Chromium verhält sich anders; das iOS-Verhalten wird hier per Init-Skript nachgestellt.
 */
import { expect, test } from "@playwright/test";
import { CODES, loginWithCode } from "./fixtures";

test.skip(({ isMobile }) => !isMobile, "Handy-Menü gibt es nur in der mobilen Ansicht");

/** Wie iOS-WebKit: Antippen eines Links nimmt den Fokus weg, fokussiert den Link aber nicht. */
const IOS_LINK_FOCUS = () => {
  document.addEventListener(
    "mousedown",
    (event) => {
      if ((event.target as Element | null)?.closest?.("a")) {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
      }
    },
    true,
  );
};

test("Menü-Eintrag antippen navigiert (iOS-Fokusverhalten)", async ({ page }) => {
  await page.addInitScript(IOS_LINK_FOCUS);
  await loginWithCode(page, CODES.anna);
  const menu = page.getByRole("button", { name: "Menü" });
  await menu.click();
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  await nav.getByRole("link", { name: "Location" }).last().click();
  await expect(page).toHaveURL(/\/location$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");

  // Zweiter Eintrag nach der Navigation – ebenfalls ohne Fokus auf dem Link.
  await menu.click();
  await nav.getByRole("link", { name: "Blog" }).last().click();
  await expect(page).toHaveURL(/\/blog$/);
});

test("Tippen neben das Menü schließt es weiterhin", async ({ page }) => {
  await loginWithCode(page, CODES.anna);
  const menu = page.getByRole("button", { name: "Menü" });
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  const size = page.viewportSize()!;
  await page.mouse.click(10, size.height - 10);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("Escape schließt das Menü und setzt den Fokus zurück", async ({ page }) => {
  await loginWithCode(page, CODES.anna);
  const menu = page.getByRole("button", { name: "Menü" });
  await menu.click();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeFocused();
});
