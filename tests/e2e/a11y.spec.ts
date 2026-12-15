/**
 * Barrierefreiheit (Phase 3, WCAG 2.2 AA): axe-Scan aller Seiten als Gast, Admin und ohne
 * Anmeldung (Desktop + Mobil über die Playwright-Projekte), Zoom/Reflow ohne horizontales
 * Scrollen, Zusage komplett per Tastatur.
 *
 * Kriterium: 0 kritische/ernste Verstöße. Mittlere/geringe werden als Annotation gemeldet.
 * Zusammenfassung je Lauf: test-results/axe-<projekt>.jsonl (für docs/TESTBERICHT.md).
 */
import AxeBuilder from "@axe-core/playwright";
import { appendFileSync, mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { loginAdmin } from "./attack";
import { createTestHousehold, deleteHousehold, query, unique } from "./db";
import { CODES, loginWithCode } from "./fixtures";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

const PUBLIC_PAGES = ["/login", "/admin/login", "/datenschutz", "/impressum", "/l"];
const GUEST_PAGES = ["/", "/blog", "/blog/willkommen", "/blog/neu", "/location", "/fotos", "/fotos/hochladen", "/zusage"];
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

/** Wartet, bis gestreamte Inhalte (Suspense) da sind. */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[aria-busy="true"], .animate-pulse')).toHaveCount(0, { timeout: 10_000 }).catch(() => undefined);
}

async function scan(page: Page, path: string, role: string) {
  await page.goto(path);
  await settle(page);
  const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
  mkdirSync("test-results", { recursive: true });
  appendFileSync(`test-results/axe-${test.info().project.name}.jsonl`, `${JSON.stringify({ role, path, violations: summary })}\n`);
  for (const v of summary.filter((s) => s.impact !== "critical" && s.impact !== "serious")) {
    test.info().annotations.push({ type: `axe ${v.impact}`, description: `${path}: ${v.id} (${v.nodes}×) – ${v.help}` });
  }
  return summary.filter((s) => s.impact === "critical" || s.impact === "serious");
}

test.describe("axe (WCAG 2.2 AA)", () => {
  test("öffentliche Seiten", async ({ page }) => {
    const problems = [];
    for (const path of PUBLIC_PAGES) problems.push(...(await scan(page, path, "öffentlich")).map((v) => ({ path, ...v })));
    // Login mit Fehlermeldung
    await page.goto("/login");
    await page.getByLabel("Dein Code").fill("FALSCH-12345");
    await page.getByRole("button", { name: "Anmelden" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "passt leider nicht" })).toBeVisible();
    const err = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    problems.push(...err.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => ({ path: "/login (Fehler)", id: v.id })));
    expect(problems).toEqual([]);
  });

  test("Gästeseiten", async ({ page }) => {
    await loginWithCode(page, CODES.wg);
    const problems = [];
    for (const path of GUEST_PAGES) problems.push(...(await scan(page, path, "gast")).map((v) => ({ path, ...v })));
    expect(problems).toEqual([]);
  });

  test("Zusage mit Validierungsfehlern", async ({ page }) => {
    const h = await createTestHousehold({ name: unique("A11y"), guests: ["Lea", "Tom"], events: ["Trauung & Feier", "Brunch"], maxCompanions: 1, childrenAllowed: true });
    try {
      await loginWithCode(page, h.code);
      await page.goto("/zusage");
      await page.getByRole("button", { name: "Kind hinzufügen" }).click();
      await page.getByRole("button", { name: "Antwort speichern" }).click();
      await expect(page.getByText("Bitte prüfe die markierten Angaben.")).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
      expect(result.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => v.id)).toEqual([]);
    } finally {
      await deleteHousehold(h.id);
    }
  });

  test("Admin-Seiten", async ({ page }) => {
    test.setTimeout(120_000);
    await loginAdmin(page);
    const problems = [];
    for (const path of ADMIN_PAGES) problems.push(...(await scan(page, path, "admin")).map((v) => ({ path, ...v })));
    expect(problems).toEqual([]);
  });
});

test.describe("Zoom 200 % / Reflow", () => {
  /** Kein horizontales Scrollen der Seite (Elemente mit eigenem Scrollbereich, z. B. Tabellen, zählen nicht). */
  async function overflow(page: Page) {
    return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  }

  // Seitenzoom 200 % auf 1280 px = 640 px CSS-Breite; Textzoom = Browser-Schriftgröße 32 statt 16 px
  // (wie Chrome-Einstellung „Schriftgröße“ – skaliert auch rem-Breakpoints); 320 px = WCAG 1.4.10.
  const MODES = [
    { name: "Seitenzoom 200 % (640 px, 2×)", width: 640, fontPx: 16 },
    { name: "Textzoom 200 % (640 px, Schrift 32 px)", width: 640, fontPx: 32 },
    { name: "Reflow 320 px (WCAG 1.4.10)", width: 320, fontPx: 16 },
  ];
  for (const mode of MODES) {
    test(`kein horizontales Scrollen – ${mode.name}`, async ({ browser }) => {
      test.skip(test.info().project.name !== "desktop", "einmal je Lauf genügt");
      test.setTimeout(120_000);
      const ctx = await browser.newContext({ viewport: { width: mode.width, height: 800 }, deviceScaleFactor: 2, locale: "de-DE" });
      const page = await ctx.newPage();
      if (mode.fontPx !== 16) {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send("Page.enable");
        await cdp.send("Page.setFontSizes", { fontSizes: { standard: mode.fontPx, fixed: Math.round(mode.fontPx * 0.8125) } });
      }
      const results: { path: string; px: number }[] = [];
      const check = async (path: string) => {
        await page.goto(path);
        await settle(page);
        results.push({ path, px: await overflow(page) });
      };
      for (const path of PUBLIC_PAGES) await check(path);
      await loginWithCode(page, CODES.wg);
      for (const path of GUEST_PAGES) await check(path);
      await ctx.clearCookies();
      await loginAdmin(page);
      for (const path of ADMIN_PAGES) await check(path);
      mkdirSync("test-results", { recursive: true });
      appendFileSync("test-results/reflow.jsonl", `${JSON.stringify({ mode: mode.name, results })}\n`);
      expect(results.filter((r) => r.px > 1)).toEqual([]);
      await ctx.close();
    });
  }
});

test("Zusage komplett per Tastatur (ohne Maus), sichtbarer Fokus", async ({ page }) => {
  const h = await createTestHousehold({ name: unique("Tastatur"), guests: ["Uwe", "Vera"], events: ["Trauung & Feier", "Brunch"] });
  try {
    await loginWithCode(page, h.code);
    await page.goto("/zusage");
    await expect(page.getByRole("button", { name: "Antwort speichern" })).toBeVisible();
    await page.locator("body").focus();

    let answered = 0;
    let submitted = false;
    const unfocusable: string[] = [];
    for (let i = 0; i < 80 && !submitted; i++) {
      await page.keyboard.press("Tab");
      const el = await page.evaluate(() => {
        const a = document.activeElement as HTMLInputElement | null;
        if (!a) return null;
        const s = getComputedStyle(a);
        const ring = s.outlineStyle !== "none" && s.outlineWidth !== "0px";
        const shadow = s.boxShadow !== "none";
        return { tag: a.tagName, type: a.type, value: a.value, text: (a.textContent ?? "").trim(), checked: a.checked, focusVisible: a.matches(":focus-visible"), visibleRing: ring || shadow };
      });
      if (!el) continue;
      if (el.tag === "INPUT" && el.type === "radio") {
        if (el.value === "zugesagt" && !el.checked) {
          await page.keyboard.press("Space");
          answered++;
        }
      } else if (el.tag === "BUTTON" && el.text.startsWith("Antwort speichern")) {
        if (!el.visibleRing) unfocusable.push("Antwort speichern");
        await page.keyboard.press("Enter");
        submitted = true;
      } else if ((el.tag === "A" || el.tag === "BUTTON") && !el.visibleRing) {
        unfocusable.push(`${el.tag} ${el.text}`);
      }
    }
    expect(answered).toBe(4); // 2 Personen × 2 Programmpunkte
    expect(submitted).toBe(true);
    await expect(page.getByText("Danke! Deine Antwort ist gespeichert.")).toBeVisible();
    // Fokus springt auf die Erfolgsmeldung (Screenreader/Tastatur)
    await expect(page.locator(":focus")).toContainText("Danke!");
    expect(unfocusable).toEqual([]);
    expect(await query("select status from rsvps where guest_id in (?, ?)", h.guestIds)).toHaveLength(4);
  } finally {
    await deleteHousehold(h.id);
  }
});
