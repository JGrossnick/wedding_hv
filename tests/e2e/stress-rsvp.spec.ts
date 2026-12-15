/**
 * Stresstest Zusage (Phase 3): Frist nach dem Laden des Formulars, manipulierte Formulare
 * (fremde IDs, Version, Begleitungen, Kinder, nicht eingeladene Punkte), riesige und
 * feindliche Eingaben, Doppelklick, zwei Tabs, Zurück-Button.
 * Jeder Test legt eigene Haushalte an (unabhängig von den Seed-Daten).
 */
import { expect, test, type Page } from "@playwright/test";
import { createTestHousehold, deleteHousehold, eventId, getSetting, query, setSetting, unique, type TestHousehold } from "./db";
import { loginWithCode } from "./fixtures";

const SUCCESS = "Danke! Deine Antwort ist gespeichert.";
const FEIER = "Trauung & Feier";

async function answerAll(page: Page, answer: "Ja, dabei" | "Leider nicht") {
  // Erst wenn das Formular gestreamt ist (sonst zählt die Schleife 0 Gruppen).
  await expect(page.getByRole("button", { name: "Antwort speichern" })).toBeVisible();
  const groups = page.getByRole("group");
  const n = await groups.count();
  for (let i = 0; i < n; i++) await groups.nth(i).getByRole("radio", { name: answer }).check();
}

/** Versteckte Felder ins Zusageformular schmuggeln (wie ein manipulierter POST). */
async function inject(page: Page, fields: Record<string, string>) {
  await page.evaluate((f) => {
    // Das Zusageformular (nicht das Abmelde-Formular im Kopf) erkennt man am Versionsfeld.
    const form = document.querySelector<HTMLInputElement>('input[name="version"]')!.form!;
    for (const [name, value] of Object.entries(f)) {
      let input = form.querySelector<HTMLInputElement>(`input[type=hidden][name="${CSS.escape(name)}"]`);
      if (!input) {
        input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        form.appendChild(input);
      }
      input.value = value;
    }
  }, fields);
}

async function responses(householdId: number) {
  return query<{ version: number; message: string | null }>("select version, message from household_responses where household_id = ?", [householdId]);
}
async function answers(householdId: number) {
  return query<{ status: string; event_id: number }>(
    "select r.status, r.event_id from rsvps r join guests g on g.id = r.guest_id where g.household_id = ?",
    [householdId],
  );
}

const created: number[] = [];
async function household(opts: Partial<Parameters<typeof createTestHousehold>[0]> = {}): Promise<TestHousehold> {
  const h = await createTestHousehold({ name: unique("Stress"), guests: ["Sina"], events: [FEIER], ...opts });
  created.push(h.id);
  return h;
}
test.afterAll(async () => {
  for (const id of created.splice(0)) await deleteHousehold(id);
});

test("Frist läuft ab, während das Formular offen ist → Speichern wird serverseitig abgelehnt", async ({ page }) => {
  test.setTimeout(200_000);
  const h = await household();
  await loginWithCode(page, h.code);
  await page.goto("/zusage");
  await answerAll(page, "Ja, dabei");

  const previous = await getSetting("rsvp_deadline");
  await setSetting("rsvp_deadline", "2020-01-01T00:00:00+01:00");
  try {
    await page.getByRole("button", { name: "Antwort speichern" }).click();
    await expect(page.getByText(/Frist für Antworten ist (leider )?abgelaufen/).first()).toBeVisible();
    await expect(page.getByText(SUCCESS)).toHaveCount(0);
    expect(await responses(h.id)).toHaveLength(0);
    expect(await answers(h.id)).toHaveLength(0);
  } finally {
    await setSetting("rsvp_deadline", previous);
  }
  // Einstellungen sind gecacht (cacheLife „minutes“, Admin-Actions rufen updateTag). Die Frist
  // wurde hier direkt in der DB geändert – warten, bis die Seite wieder offen ist, damit die
  // folgenden Tests nicht die abgelaufene Frist aus dem Cache sehen.
  await expect(async () => {
    await page.goto("/zusage");
    await expect(page.getByRole("button", { name: "Antwort speichern" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 150_000, intervals: [2_000, 5_000] });
});

test("manipulierte Formulare: fremde Person, fremder/nicht eingeladener Punkt, Version, Begleitung, Kind → abgewiesen", async ({ page }) => {
  const h = await household();
  const other = await household({ guests: ["Fremd"] });
  const brunch = await eventId("Brunch");
  const feier = await eventId(FEIER);
  await loginWithCode(page, h.code);

  const attempts: { name: string; fields: Record<string, string>; expected: RegExp }[] = [
    { name: "fremde guest_id", fields: { [`g.${other.guestIds[0]}.diet`]: "standard", [`g.${other.guestIds[0]}.allergies`]: "", [`g.${other.guestIds[0]}.e.${feier}`]: "abgesagt" }, expected: /passen nicht zu deiner Einladung/ },
    { name: "fremde Person löschen", fields: { [`g.${other.guestIds[0]}.remove`]: "1" }, expected: /passen nicht zu deiner Einladung/ },
    { name: "nicht eingeladener Programmpunkt", fields: { [`g.${h.guestIds[0]}.e.${brunch}`]: "zugesagt" }, expected: /passen nicht zu deiner Einladung/ },
    { name: "Version manipuliert", fields: { version: "999" }, expected: /gerade eben geändert/ },
    {
      name: "Begleitung obwohl max. 0",
      fields: { "n.evil1.kind": "companion", "n.evil1.first": "Eva", "n.evil1.diet": "standard", [`n.evil1.e.${feier}`]: "zugesagt" },
      expected: /Bitte prüfe die markierten Angaben/,
    },
    {
      name: "Kind obwohl nicht erlaubt",
      fields: { "n.evil2.kind": "child", "n.evil2.first": "Kai", "n.evil2.diet": "kinder", [`n.evil2.e.${feier}`]: "zugesagt" },
      expected: /Bitte prüfe die markierten Angaben/,
    },
    { name: "ungültige Personen-Art", fields: { "n.evil3.kind": "admin", "n.evil3.first": "X" }, expected: /Formular ist unvollständig/ },
  ];
  for (const attempt of attempts) {
    await page.goto("/zusage");
    await answerAll(page, "Ja, dabei");
    await inject(page, attempt.fields);
    await page.getByRole("button", { name: "Antwort speichern" }).click();
    await expect(page.getByText(attempt.expected).first(), attempt.name).toBeVisible();
    expect(await responses(h.id), attempt.name).toHaveLength(0);
  }
  expect(await answers(other.id)).toHaveLength(0);
  expect(await query("select id from guests where household_id = ?", [other.id])).toHaveLength(1);
  expect(await query("select id from guests where household_id = ?", [h.id])).toHaveLength(1);
});

test("riesige und feindliche Eingaben: freundliche Fehler, sichere Anzeige (kein Skript, kein Dialog)", async ({ page }) => {
  const h = await household({ maxCompanions: 1 });
  page.on("dialog", (d) => {
    throw new Error(`Unerwarteter Dialog: ${d.message()}`);
  });
  await loginWithCode(page, h.code);
  await page.goto("/zusage");
  await answerAll(page, "Ja, dabei");

  // 10.000 Zeichen (maxlength im Browser wird von einem Angreifer einfach umgangen)
  const message = page.getByLabel(/Nachricht an das Brautpaar/);
  await message.evaluate((el: HTMLTextAreaElement) => el.removeAttribute("maxlength"));
  await message.fill("🎉".repeat(5_000));
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText(/Deine Nachricht ist zu lang/)).toBeVisible();
  expect(await responses(h.id)).toHaveLength(0);

  // HTML/Script, SQL, Emojis und Nullbyte in Nachricht und Name der Begleitung
  const evil = `<img src=x onerror="alert('xss')"><script>alert(1)</script> ' OR 1=1; DROP TABLE guests;-- 💍`;
  await page.getByRole("button", { name: "Begleitperson hinzufügen" }).click();
  const neu = page.getByRole("region", { name: "Neue Begleitperson 1" });
  await neu.getByLabel("Vorname").fill(`<b>Zoë</b>\u0000 🎉`);
  await answerAll(page, "Ja, dabei");
  await message.fill(evil);
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText(SUCCESS)).toBeVisible();
  expect((await responses(h.id))[0].message).toBe(evil);
  const names = (await query<{ first_name: string }>("select first_name from guests where household_id = ?", [h.id])).map((r) => r.first_name);
  expect(names).toContain("<b>Zoë</b> 🎉"); // Nullbyte entfernt, Rest unverändert

  // Anzeige als Text – auf Zusage- und Startseite
  await page.reload();
  await expect(page.getByLabel(/Nachricht an das Brautpaar/)).toHaveValue(evil);
  await expect(page.getByRole("region", { name: "<b>Zoë</b> 🎉" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("<b>Zoë</b> 🎉").first()).toBeVisible();
  expect(await page.locator("b", { hasText: "Zoë" }).count()).toBe(0);
});

test("Doppelklick auf „Antwort speichern“ → einmal gespeichert, Erfolgsmeldung statt Konflikt", async ({ page }) => {
  const h = await household();
  await loginWithCode(page, h.code);
  await page.goto("/zusage");
  await answerAll(page, "Ja, dabei");
  await page.getByRole("button", { name: "Antwort speichern" }).dblclick();
  await expect(page.getByText(SUCCESS)).toBeVisible();
  await expect(page.getByText("Neuer Stand geladen")).toHaveCount(0);
  expect((await responses(h.id))[0].version).toBe(1);
});

test("zwei Tabs: Tab A ergänzt eine Begleitung, Tab B speichert alten Stand → Hinweis, nichts geht verloren", async ({ context }) => {
  const h = await household({ maxCompanions: 1 });
  const a = await context.newPage();
  await loginWithCode(a, h.code);
  const b = await context.newPage();
  for (const p of [a, b]) {
    await p.goto("/zusage");
    await answerAll(p, "Ja, dabei");
  }
  await a.getByRole("button", { name: "Begleitperson hinzufügen" }).click();
  await a.getByRole("region", { name: "Neue Begleitperson 1" }).getByLabel("Vorname").fill("Clara");
  await answerAll(a, "Ja, dabei");
  await a.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(a.getByText(SUCCESS)).toBeVisible();

  await answerAll(b, "Leider nicht");
  await b.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(b.getByText("Neuer Stand geladen")).toBeVisible();
  await expect(b.getByRole("region", { name: "Clara" })).toBeVisible();
  expect((await answers(h.id)).every((r) => r.status === "zugesagt")).toBe(true);
  expect(await answers(h.id)).toHaveLength(2);
});

test("Zurück-Button nach dem Speichern zeigt den gespeicherten Stand; erneutes Speichern klappt", async ({ page }) => {
  const h = await household();
  await loginWithCode(page, h.code);
  await page.goto("/");
  await page.goto("/zusage");
  await answerAll(page, "Ja, dabei");
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText(SUCCESS)).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/zusage$/);
  await expect(page.getByRole("radio", { name: "Ja, dabei" }).first()).toBeChecked();
  await answerAll(page, "Leider nicht");
  await page.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(page.getByText(SUCCESS)).toBeVisible();
  expect((await answers(h.id))[0].status).toBe("abgesagt");
  expect((await responses(h.id))[0].version).toBe(2);
});
