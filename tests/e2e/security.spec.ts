/**
 * Security-Audit Phase 3 – dynamische Gegenproben gegen den Production-Build (docs/SECURITY.md).
 *
 * Server Actions sind öffentliche POST-Endpunkte. Die Action-IDs (pro Build gesalzen) lesen wir aus
 * dem Server-Manifest des Builds und rufen die Actions DIREKT auf – so wie es ein Angreifer täte,
 * der eine ID kennt. Erwartung: ohne gültige (bzw. passende) Sitzung weder Daten noch Wirkung.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { CODES, loginWithCode } from "./fixtures";

type ManifestEntry = { exportedName?: string; filename?: string };
const manifest = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../.next/server/server-reference-manifest.json"), "utf8"),
) as { node: Record<string, ManifestEntry> };
const entries = Object.entries(manifest.node);
const actionId = (name: string) => {
  const found = entries.find(([, v]) => v.exportedName === name);
  if (!found) throw new Error(`Action ${name} nicht im Manifest`);
  return found[0];
};
const cacheFunctionIds = entries.filter(([, v]) => v.exportedName?.startsWith("$$RSC_SERVER_CACHE")).map(([id]) => id);

/** Inhalte aus der Seed-DB, die ohne Sitzung nie in einer Antwort stehen dürfen. */
const PRIVATE = ["Viviane", "Hannes", "Standesamt", "Rathausplatz", "Musterstadt", "Willkommen", "kennengelernt", "Petra", "Erika"];
const FAKE = "A".repeat(43);

/** POST wie der React-Client: Felder `_1_<name>`, Wurzel `0` = Argumentliste. */
async function callAction(
  request: APIRequestContext,
  id: string,
  opts: { cookie?: string; args?: unknown[]; fields?: Record<string, string>; path?: string },
) {
  // FormData statt Objekt: Die Wurzel „0“ muss NACH den Feldern stehen (in Objekten kämen
  // ganzzahlige Schlüssel immer zuerst – dann ignoriert React die Felder).
  const multipart = new FormData();
  for (const [k, v] of Object.entries(opts.fields ?? {})) multipart.append(`_1_${k}`, v);
  multipart.append("0", JSON.stringify(opts.args ?? [{ status: "idle" }, "$K1"]));
  const baseURL = test.info().project.use.baseURL!;
  const res = await request.post(opts.path ?? "/login", {
    headers: {
      "Next-Action": id,
      Accept: "text/x-component",
      Origin: baseURL,
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
    },
    multipart,
    maxRedirects: 0,
  });
  return { status: res.status(), redirect: res.headers()["x-action-redirect"] ?? "", body: await res.text() };
}

test.describe("Audit Phase 3", () => {
  test("F1: 'use cache'-Funktionen liefern über ihre Action-ID keine Daten (ohne/mit gefälschtem Cookie)", async ({ request }) => {
    expect(cacheFunctionIds.length).toBeGreaterThan(0);
    for (const id of cacheFunctionIds) {
      for (const cookie of [undefined, `__Host-hv_session=${FAKE}`]) {
        for (const args of [[], ["home"], ["datenschutz", "home"], [50]]) {
          const r = await callAction(request, id, { cookie, args, path: "/login" });
          for (const word of PRIVATE) expect(r.body, `${id} ${JSON.stringify(args)} → ${word}`).not.toContain(word);
        }
      }
    }
  });

  test("Admin-Actions mit Gast-Sitzung oder gefälschtem Cookie: Umleitung auf /admin/login, keine Wirkung", async ({ page }) => {
    await loginWithCode(page, CODES.wg);
    const guestCookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const attacks: [string, Record<string, string>, unknown[]?][] = [
      ["saveSettingsAction", { partner_1_name: "GEHACKT" }],
      ["createAdminAction", { name: "Angreifer", password: "ein sehr langes Angreifer-Passwort" }],
      ["regenerateCodeAction", { id: "1" }],
      ["logoutAllGuestsAction", {}, []],
      ["deleteHouseholdAction", { id: "1" }],
      ["savePageAction", { slug: "home", title: "GEHACKT", bodyMd: "GEHACKT" }],
      ["purgePlanningAction", { backup: "on", confirm: "LÖSCHEN" }],
      ["purgeMediaAction", { backup: "on", confirm: "LÖSCHEN" }],
      ["deleteEventAction", { id: "1" }],
    ];
    for (const cookie of [guestCookie, `__Host-hv_session=${FAKE}`]) {
      for (const [name, fields, args] of attacks) {
        const r = await callAction(page.request, actionId(name), { cookie, fields, args, path: "/admin" });
        expect(r.redirect, name).toContain("/admin/login");
      }
    }
    // Gast-Sitzung lebt noch (logoutAllGuests hat nicht gewirkt), Inhalte unverändert.
    await page.goto("/");
    await expect(page.getByText("GEHACKT")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Abmelden" }).or(page.getByRole("button", { name: "Menü" })).first()).toBeVisible();
  });

  test("Gast ändert keine fremden Beiträge; fremder Origin wird abgewiesen", async ({ page }) => {
    await loginWithCode(page, CODES.wg); // darf bloggen – aber nur eigene Beiträge
    const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const fields = { id: "1", title: "GEHACKT", slug: "", excerpt: "", bodyMd: "x", coverPhotoId: "", status: "veröffentlicht" };
    const r = await callAction(page.request, actionId("savePostAction"), { cookie, fields, path: "/blog" });
    expect(r.body).toMatch(/Berechtigung|gibt es nicht mehr/);
    const del = await callAction(page.request, actionId("deletePostAction"), { cookie, fields: { id: "1" }, path: "/blog" });
    expect(del.body).toMatch(/Berechtigung|gibt es nicht mehr/);

    const res = await page.request.post("/blog", {
      headers: { "Next-Action": actionId("savePostAction"), Accept: "text/x-component", Origin: "https://evil.example", cookie },
      multipart: (() => {
        const fd = new FormData();
        fd.append("_1_title", "GEHACKT");
        fd.append("0", JSON.stringify([{ status: "idle" }, "$K1"]));
        return fd;
      })(),
      maxRedirects: 0,
    });
    expect(res.status()).toBeGreaterThanOrEqual(400);
    await page.goto("/blog");
    await expect(page.getByText("GEHACKT")).toHaveCount(0);
  });

  test("F2: Security-Header inkl. CSP auf Seiten und API", async ({ request }) => {
    for (const p of ["/login", "/datenschutz", "/api/fotos/1"]) {
      const res = await request.get(p, { maxRedirects: 0 });
      const h = res.headers();
      expect(h["content-security-policy"], p).toContain("frame-ancestors 'none'");
      expect(h["content-security-policy"], p).not.toContain("unsafe-eval");
      expect(h["cross-origin-opener-policy"], p).toBe("same-origin");
      expect(h["x-frame-options"], p).toBe("DENY");
      expect(h["x-content-type-options"], p).toBe("nosniff");
      expect(h["strict-transport-security"], p).toContain("max-age=");
      expect(h["x-robots-tag"], p).toContain("noindex");
      expect(h["x-powered-by"], p).toBeUndefined();
    }
  });

  test("F2: Seiten funktionieren unter der CSP (keine CSP-Verstöße in der Konsole)", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => {
      if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
    });
    await loginWithCode(page, CODES.wg);
    for (const p of ["/", "/zusage", "/blog", "/fotos", "/fotos/hochladen", "/location"]) {
      await page.goto(p);
      await page.waitForLoadState("networkidle");
    }
    expect(violations).toEqual([]);
  });

  test("F3: Design-System-Vorschau ist im Production-Build nicht erreichbar", async ({ request }) => {
    for (const p of ["/designsystem", "/designsystem/admin"]) {
      const res = await request.get(p, { maxRedirects: 0 });
      const body = await res.text();
      expect(res.status() === 404 || res.status() === 307, `${p}: ${res.status()}`).toBe(true);
      expect(body).not.toContain("Viviane");
    }
  });

  test("D3: Selbstauskunft liefert nur den eigenen Haushalt (ohne Sitzung 401)", async ({ page, request }) => {
    expect((await request.get("/api/meine-daten", { maxRedirects: 0 })).status()).toBe(401);
    expect(
      (await request.get("/api/meine-daten", { maxRedirects: 0, headers: { cookie: `__Host-hv_session=${FAKE}` } })).status(),
    ).toBe(401);
    await loginWithCode(page, CODES.oma);
    await page.goto("/zusage");
    await expect(page.getByRole("link", { name: /Meine gespeicherten Daten herunterladen/ })).toBeVisible();
    const res = await page.request.get("/api/meine-daten?haushalt=1&id=1");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toMatch(/^attachment; filename="meine-daten-/);
    expect(res.headers()["cache-control"]).toBe("no-store");
    const data = await res.json();
    expect(data.household.displayName).toBe("Oma Erika");
    expect(data.household).not.toHaveProperty("notes");
    const text = JSON.stringify(data);
    for (const other of ["Petra", "Familie Beispiel", "Trauzeugen-WG"]) expect(text).not.toContain(other);
  });

  test("Sitzungs-Cookie: __Host-, HttpOnly, Secure, SameSite=Lax, Path=/", async ({ page }) => {
    await loginWithCode(page, CODES.oma);
    const cookie = (await page.context().cookies()).find((c) => c.name === "__Host-hv_session");
    expect(cookie).toBeDefined();
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
  });
});
