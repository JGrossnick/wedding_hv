/**
 * Seed: legt Platzhalter-Inhalte und Demo-Haushalte an (nur Entwicklung/Preview!).
 *
 *   npm run db:seed                         # lokale SQLite-Datei (file:…)
 *   SEED_ALLOW=1 npm run db:seed            # z. B. Preview-Datenbank bei Turso
 *
 * Idempotent: vorhandene Einstellungen, Seiten, Programmpunkte (gleicher Titel),
 * Artikel (gleicher Slug) und Haushalte (gleicher Anzeigename) bleiben unverändert.
 * Gast-Codes werden nur für NEU angelegte Haushalte erzeugt und einmalig ausgegeben.
 * Es wird kein Admin angelegt – das erste Admin-Passwort entsteht über die Einrichtungsseite.
 *
 *   SEED_FIXED_CODES=1 npm run db:seed      # feste, bekannte Test-Codes (nur file:-DBs, z. B. E2E)
 *
 * Die festen Codes stehen unten bei den Demo-Haushalten (`fixedCode`) und sind NUR für lokale
 * Test-Datenbanken gedacht – das Skript verweigert sie für entfernte Datenbanken.
 */
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { databaseConfig } from "../src/db/config";
import * as schema from "../src/db/schema";
import { defaultSettingRows } from "../src/db/settings-keys";
import { encryptCodeForPrint, generateGuestCode, hashGuestCode } from "../src/lib/auth/codes";

const {
  events,
  guests,
  householdEvents,
  householdResponses,
  households,
  pages,
  posts,
  rsvps,
  settings,
} = schema;

type Db = ReturnType<typeof drizzle<typeof schema>>;
type EventKey = "standesamt" | "feier" | "brunch";

// ---------------------------------------------------------------------------
// Platzhalter-Inhalte
// ---------------------------------------------------------------------------
const PAGES: schema.NewPage[] = [
  {
    slug: "home",
    title: "Willkommen",
    bodyMd: `Schön, dass du da bist!

Wir heiraten – und wir freuen uns riesig, diesen Tag mit dir zu feiern.
Auf dieser Seite findest du alles Wichtige: den **Ablauf**, die **Location**,
Neuigkeiten im **Blog** und später auch die **Fotos**.

Bitte gib uns unter **Zusage** bis zur Frist Bescheid, ob du dabei bist.

*(Platzhaltertext – im Admin-Bereich unter „Inhalte“ änderbar.)*`,
  },
  {
    slug: "location",
    title: "Location & Anreise",
    bodyMd: `## Die Location

**Name der Location**
Musterstraße 1
12345 Musterstadt

## Anreise

- **Mit dem Auto:** Parkplätze direkt an der Location (Platzhalter).
- **Mit Bahn & Bus:** Nächste Haltestelle „Musterplatz“, ca. 5 Minuten Fußweg.

## Übernachtung

Wir haben ein Zimmerkontingent im *Hotel Beispiel* reserviert (Stichwort „Hochzeit“).

*(Platzhaltertext – im Admin-Bereich unter „Inhalte“ änderbar.)*`,
  },
  {
    slug: "datenschutz",
    title: "Datenschutzerklärung",
    bodyMd: `## Verantwortlich

Vorname Nachname, Musterstraße 1, 12345 Musterstadt, hochzeit@example.org

## Welche Daten wir speichern

- Namen der eingeladenen Personen und deren Zusagen
- Essenswünsche und Allergien (nur, wenn du sie angibst) – zur Planung des Essens
- Freiwillige Nachrichten, Blogbeiträge und Fotos
- Technisch notwendige Sitzungs-Cookies für den Login

Es gibt **kein Tracking** und keine Weitergabe an Dritte außer an unsere Hosting-Dienstleister.

## Löschung

Alle Daten werden spätestens drei Monate nach der Hochzeit gelöscht.

*(Platzhalter – der endgültige Text folgt.)*`,
  },
  {
    slug: "impressum",
    title: "Impressum",
    bodyMd: `Angaben gemäß § 5 DDG:

Vorname Nachname
Musterstraße 1
12345 Musterstadt

E-Mail: hochzeit@example.org

Private, nicht-kommerzielle Website.

*(Platzhalter – der endgültige Text folgt.)*`,
  },
];

/** Datum 18.09.2027 ist fest, Uhrzeiten/Orte sind Platzhalter (UTC; MESZ = UTC+2). */
const EVENTS: (schema.NewEvent & { key: EventKey })[] = [
  {
    key: "standesamt",
    title: "Standesamt",
    startsAt: "2027-09-18T09:00:00.000Z",
    endsAt: "2027-09-18T10:00:00.000Z",
    locationName: "Standesamt Musterstadt",
    address: "Rathausplatz 1, 12345 Musterstadt",
    description: "Die standesamtliche Trauung im kleinen Kreis.",
    sortOrder: 10,
  },
  {
    key: "feier",
    title: "Trauung & Feier",
    startsAt: "2027-09-18T12:00:00.000Z",
    endsAt: "2027-09-19T00:00:00.000Z",
    locationName: "Name der Location",
    address: "Musterstraße 1, 12345 Musterstadt",
    description: "Freie Trauung, anschließend Sektempfang, Abendessen und Party.",
    sortOrder: 20,
  },
  {
    key: "brunch",
    title: "Brunch",
    startsAt: "2027-09-19T08:30:00.000Z",
    endsAt: "2027-09-19T11:00:00.000Z",
    locationName: "Name der Location",
    address: "Musterstraße 1, 12345 Musterstadt",
    description: "Gemütlicher Ausklang am Tag danach.",
    sortOrder: 30,
  },
];

const POSTS: schema.NewPost[] = [
  {
    title: "Herzlich willkommen auf unserer Hochzeitsseite",
    slug: "willkommen",
    excerpt: "Hier findest du ab jetzt alle Neuigkeiten rund um unsere Hochzeit.",
    bodyMd: `Wir freuen uns sehr, dass du dabei bist!

In diesem Blog halten wir dich auf dem Laufenden – über den Ablauf,
die Location und alles, was sonst noch wichtig ist.

*(Platzhalter-Artikel)*`,
    authorKind: "admin",
    status: "veröffentlicht",
    publishedAt: "2026-12-01T10:00:00.000Z",
  },
  {
    title: "Wie wir uns kennengelernt haben",
    slug: "wie-wir-uns-kennengelernt-haben",
    excerpt: "Die Geschichte, wie alles begann.",
    bodyMd: `Es war einmal …

*(Platzhalter-Artikel – hier kommt eure Geschichte hin.)*`,
    authorKind: "admin",
    status: "veröffentlicht",
    publishedAt: "2026-12-10T10:00:00.000Z",
  },
];

interface DemoGuest {
  firstName: string;
  lastName: string;
  isChild?: boolean;
  isCompanion?: boolean;
  diet?: schema.Diet;
  allergies?: string;
  /** Vorab-Zusagen für das Demo-Dashboard. */
  rsvp?: Partial<Record<EventKey, schema.RsvpStatus>>;
}

interface DemoHousehold {
  displayName: string;
  /** Bekannter Code für E2E-Tests (nur mit SEED_FIXED_CODES=1 und file:-DB). */
  fixedCode: string;
  canPost?: boolean;
  canUpload?: boolean;
  maxCompanions?: number;
  childrenAllowed?: boolean;
  invitedTo: EventKey[];
  message?: string;
  guests: DemoGuest[];
}

const HOUSEHOLDS: DemoHousehold[] = [
  {
    displayName: "Familie Beispiel",
    fixedCode: "SONNE-10001",
    childrenAllowed: true,
    invitedTo: ["standesamt", "feier", "brunch"],
    guests: [
      { firstName: "Petra", lastName: "Beispiel" },
      { firstName: "Thomas", lastName: "Beispiel", diet: "vegetarisch" },
      { firstName: "Lena", lastName: "Beispiel", isChild: true, diet: "kinder" },
    ],
  },
  {
    displayName: "Anna Muster mit Begleitung",
    fixedCode: "BLUME-20002",
    maxCompanions: 1,
    invitedTo: ["feier", "brunch"],
    message: "Wir freuen uns sehr! Gibt es eine Kinderbetreuung? (Demo-Nachricht)",
    guests: [
      { firstName: "Anna", lastName: "Muster", rsvp: { feier: "zugesagt", brunch: "abgesagt" } },
      {
        firstName: "Jonas",
        lastName: "Begleiter",
        isCompanion: true,
        diet: "vegan",
        allergies: "Erdnüsse",
        rsvp: { feier: "zugesagt", brunch: "abgesagt" },
      },
    ],
  },
  {
    displayName: "Trauzeugen-WG",
    fixedCode: "STERN-30003",
    canPost: true,
    canUpload: true,
    invitedTo: ["standesamt", "feier", "brunch"],
    guests: [
      {
        firstName: "Kim",
        lastName: "Trauzeugin",
        allergies: "Laktoseintoleranz",
        rsvp: { standesamt: "zugesagt", feier: "zugesagt", brunch: "zugesagt" },
      },
      {
        firstName: "Max",
        lastName: "Trauzeuge",
        diet: "pescetarisch",
        rsvp: { standesamt: "zugesagt", feier: "zugesagt", brunch: "zugesagt" },
      },
    ],
  },
  {
    displayName: "Ben Beispiel",
    fixedCode: "APFEL-50005",
    maxCompanions: 1,
    invitedTo: ["feier"],
    guests: [{ firstName: "Ben", lastName: "Beispiel" }],
  },
  {
    displayName: "Oma Erika",
    fixedCode: "WOLKE-40004",
    invitedTo: ["feier"],
    guests: [
      {
        firstName: "Erika",
        lastName: "Beispiel",
        diet: "vegetarisch",
        allergies: "Glutenunverträglichkeit",
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Ablauf
// ---------------------------------------------------------------------------
function assertAllowed(url: string) {
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Seed ist in Produktion (VERCEL_ENV=production) grundsätzlich gesperrt.");
  }
  if (!url.startsWith("file:") && !process.env.SEED_ALLOW) {
    throw new Error(
      "Seed verweigert: Die Datenbank ist keine lokale Datei. " +
        "Nur für Entwicklung/Preview mit SEED_ALLOW=1 ausführen.",
    );
  }
}

async function seedEvents(db: Db): Promise<Record<EventKey, number>> {
  const ids = {} as Record<EventKey, number>;
  for (const { key, ...event } of EVENTS) {
    const existing = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.title, event.title))
      .get();
    if (existing) {
      ids[key] = existing.id;
      continue;
    }
    const [row] = await db.insert(events).values(event).returning({ id: events.id });
    ids[key] = row.id;
  }
  return ids;
}

async function seedHouseholds(db: Db, eventIds: Record<EventKey, number>, fixedCodes: boolean) {
  const created: { displayName: string; code: string }[] = [];
  for (const h of HOUSEHOLDS) {
    const existing = await db
      .select({ id: households.id })
      .from(households)
      .where(eq(households.displayName, h.displayName))
      .get();
    if (existing) continue;

    const code = fixedCodes ? h.fixedCode : generateGuestCode();
    await db.transaction(async (tx) => {
      const [household] = await tx
        .insert(households)
        .values({
          displayName: h.displayName,
          codeHash: hashGuestCode(code),
          codeHint: code.slice(-2),
          canPost: h.canPost ?? false,
          canUpload: h.canUpload ?? false,
          maxCompanions: h.maxCompanions ?? 0,
          childrenAllowed: h.childrenAllowed ?? false,
          notes: "Demo-Haushalt aus dem Seed",
        })
        .returning({ id: households.id });
      // Verschlüsselter Klartext für den QR-Druckbogen; Kontext (AAD) = Haushalts-ID.
      await tx
        .update(households)
        .set({ encryptedCode: encryptCodeForPrint(code, String(household.id)) })
        .where(eq(households.id, household.id));

      await tx
        .insert(householdEvents)
        .values(h.invitedTo.map((key) => ({ householdId: household.id, eventId: eventIds[key] })));

      let answered = false;
      for (const [index, g] of h.guests.entries()) {
        const [guest] = await tx
          .insert(guests)
          .values({
            householdId: household.id,
            firstName: g.firstName,
            lastName: g.lastName,
            isChild: g.isChild ?? false,
            isCompanion: g.isCompanion ?? false,
            diet: g.diet ?? "standard",
            allergies: g.allergies ?? null,
            sortOrder: index,
          })
          .returning({ id: guests.id });
        const entries = Object.entries(g.rsvp ?? {}) as [EventKey, schema.RsvpStatus][];
        if (entries.length > 0) {
          answered = true;
          await tx
            .insert(rsvps)
            .values(entries.map(([key, status]) => ({ guestId: guest.id, eventId: eventIds[key], status })));
        }
      }

      // Allergien nur mit Einwilligung (Art. 9 DSGVO, eine pro Haushalt) – wie im Zusageformular.
      const hasAllergies = h.guests.some((g) => Boolean(g.allergies?.trim()));
      if (answered || h.message || hasAllergies) {
        const now = new Date().toISOString();
        await tx.insert(householdResponses).values({
          householdId: household.id,
          message: h.message ?? null,
          submittedAt: answered || h.message ? now : null,
          allergyConsentAt: hasAllergies ? now : null,
        });
      }
    });
    created.push({ displayName: h.displayName, code });
  }
  return created;
}

async function main() {
  const config = databaseConfig();
  assertAllowed(config.url);
  const fixedCodes = process.env.SEED_FIXED_CODES === "1";
  if (fixedCodes && !config.url.startsWith("file:")) {
    throw new Error("SEED_FIXED_CODES ist nur für lokale file:-Datenbanken erlaubt.");
  }
  const client = createClient(config);
  const db = drizzle(client, { schema });
  const target = config.url.startsWith("file:") ? config.url : "entfernte Datenbank";
  console.log(`[seed] Ziel: ${target}`);

  await db.insert(settings).values(defaultSettingRows()).onConflictDoNothing();
  await db.insert(pages).values(PAGES).onConflictDoNothing();
  await db.insert(posts).values(POSTS).onConflictDoNothing();
  const eventIds = await seedEvents(db);
  const created = await seedHouseholds(db, eventIds, fixedCodes);

  if (created.length === 0) {
    console.log("[seed] Demo-Haushalte existieren bereits – keine neuen Codes.");
  } else {
    console.log("[seed] Neue Demo-Haushalte und ihre Gast-Codes (nur jetzt sichtbar):");
    for (const c of created) console.log(`  ${c.displayName.padEnd(30)} ${c.code}`);
  }
  client.close();
  console.log("[seed] fertig");
}

main().catch((err) => {
  console.error("[seed] fehlgeschlagen:", err instanceof Error ? err.message : err);
  process.exit(1);
});
