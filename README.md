# wedding_hv – Private Hochzeitswebsite von Viviane & Hannes

Eine kleine, passwortgeschützte Website für die Hochzeit am 18.09.2027. Gäste melden sich mit dem
persönlichen Code von ihrer Einladungskarte an (oder scannen den QR-Code), sagen zu oder ab, lesen
Neuigkeiten im Blog und teilen Fotos. Das Brautpaar und die Trauzeugen verwalten alles in einem
Admin-Bereich.

- **Für Admins (Bedienung):** [`docs/ADMIN-ANLEITUNG.md`](docs/ADMIN-ANLEITUNG.md)
- **Vor dem Livegang:** [`docs/RELEASE-CHECKLISTE.md`](docs/RELEASE-CHECKLISTE.md)
- Anforderungen und Plan: [`docs/PLAN.md`](docs/PLAN.md) · Abnahme: [`docs/ABNAHME.md`](docs/ABNAHME.md)
- Sicherheit: [`docs/SECURITY.md`](docs/SECURITY.md) · Datenmodell: [`docs/DATENMODELL.md`](docs/DATENMODELL.md)
  · Design: [`docs/DESIGN.md`](docs/DESIGN.md) · Tests: [`docs/TESTBERICHT.md`](docs/TESTBERICHT.md)
- Regeln für Entwickler:innen (und KI-Agenten): [`CLAUDE.md`](CLAUDE.md)

## Was steckt drin?

| Baustein | Wofür |
|---|---|
| [Next.js 16](https://nextjs.org) (App Router, Cache Components), React 19, TypeScript | Website und Server-Logik |
| Tailwind CSS 4 | Gestaltung (Farben/Schriften als Tokens in `src/app/globals.css`) |
| Drizzle ORM + libSQL | Datenbank: lokal eine SQLite-Datei, online [Turso](https://turso.tech) |
| Vercel Blob (privat) | Fotodateien |
| Vitest, Playwright, axe | Unit-, Browser- und Barrierefreiheitstests |

Ordner in Kürze: `src/app/` Seiten · `src/lib/` Logik (`src/lib/dal.ts` prüft Anmeldung und Rechte –
die einzige Stelle dafür) · `src/db/` Datenbankschema · `drizzle/` Migrationen · `scripts/` Hilfsskripte ·
`tests/` Tests · `docs/` Dokumentation.

## Lokal starten

Du brauchst **Node.js 22** oder neuer.

```bash
npm install
cp .env.example .env.local   # Testwerte für die lokale Entwicklung
npm run db:seed              # optional: Beispiel-Haushalte, -Programmpunkte und -Texte
npm run dev                  # spielt Migrationen ein und startet http://localhost:3000
```

- Lokal wird automatisch die Datei `local.db` als Datenbank benutzt; Fotos landen in `.data/blob/`.
- Der Seed gibt die Beispiel-Codes **einmal** in der Konsole aus – damit kannst du dich als Gast anmelden.
- Den ersten Admin legst du unter http://localhost:3000/admin/setup an. Der Einrichtungs-Code steht
  lokal in `.env.local` (`ADMIN_SETUP_TOKEN`).
- Alles zurücksetzen: `npm run db:reset` (löscht `local.db`, legt sie neu an und füllt Beispieldaten).

## Befehle

| Befehl | Was er tut |
|---|---|
| `npm run dev` | Migrationen einspielen, Entwicklungsserver starten |
| `npm run check` | Lint + Typprüfung + Unit-Tests (vor jedem Commit) |
| `npm test` / `npm run test:watch` | nur Unit-Tests (einmal / bei jeder Änderung) |
| `npm run test:e2e` | Browser-Tests (baut die App, startet sie auf Port 3100 mit eigener Test-DB `e2e.db`). In der Sandbox: `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e` |
| `npm run test:load` | Lasttest gegen einen laufenden lokalen Server (verweigert Turso/Production) |
| `npm run build` | Migrationen einspielen + Production-Build |
| `npm start` | gebaute App starten |
| `npm run db:generate` | nach einer Änderung an `src/db/schema.ts`: neue Migration in `drizzle/` erzeugen |
| `npm run db:migrate` | Migrationen auf die konfigurierte Datenbank anwenden |
| `npm run db:seed` / `npm run db:reset` | Beispieldaten einspielen / lokale DB neu aufsetzen |
| `npm run db:studio` | Datenbank im Browser ansehen (Drizzle Studio) |

## Umgebungsvariablen

Werte gehören **nie** ins Repository, in Chats oder Tickets. Lokal stehen Testwerte in
`.env.example` → `.env.local`; online setzt du sie in Vercel unter *Settings → Environment Variables*.
Ein sicherer Zufallswert entsteht z. B. mit `openssl rand -base64 32`.

| Name | Pflicht | Wofür |
|---|---|---|
| `TURSO_DATABASE_URL` | online | Adresse der Turso-Datenbank (`libsql://…`) |
| `TURSO_AUTH_TOKEN` | online | Zugangstoken für Turso |
| `DATABASE_URL` | lokal | Lokale Datenbankdatei, Standard `file:local.db` (wird ignoriert, wenn `TURSO_DATABASE_URL` gesetzt ist) |
| `SESSION_SECRET` | ja | Geheimer Schlüssel (≥ 32 Zeichen) für IP-Pseudonyme und Cache-Schutz |
| `CODE_PEPPER` | ja | Geheimer Schlüssel (≥ 32 Zeichen) für die Gast-Codes. **Nie mehr ändern, sobald Codes gedruckt sind.** In Production und Preview **identisch**, weil beide dieselbe Datenbank nutzen |
| `BLOB_STORE_ID` | online | Wird von Vercel automatisch gesetzt, wenn der (private) Blob-Store mit dem Projekt verbunden ist |
| `BLOB_READ_WRITE_TOKEN` | optional | Nur lokal, falls du Uploads gegen einen echten Blob-Store testen willst |
| `ADMIN_SETUP_TOKEN` | nur zur Einrichtung | Einrichtungs-Code für den ersten Admin (online ≥ 32 Zeichen). **Danach in Vercel löschen** |
| `LOCAL_BLOB_DIR` | optional | Anderer Ordner für lokale Fotos (Standard `.data/blob/`) |
| `SEED_ALLOW`, `SEED_FIXED_CODES` | optional | Nur für Seed/Tests. Der Seed läuft nie in Production; **nie gegen die echte Turso-DB verwenden** |

Von Vercel selbst gesetzt (nicht anfassen): `VERCEL`, `VERCEL_ENV`, `VERCEL_PROJECT_PRODUCTION_URL`.
Nicht setzen: `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` und nichts mit `NEXT_PUBLIC_`-Präfix für Geheimnisse.

## Deployment auf Vercel

1. Repository `JGrossnick/wedding_hv` in Vercel importieren (Framework „Next.js“; Build- und
   Install-Befehl kommen aus `vercel.json`).
2. **Blob-Store** anlegen (Storage → Blob, Zugriff **privat**) und mit dem Projekt verbinden.
3. **Turso-Datenbank** anlegen (Region EU) und `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN` setzen.
4. `SESSION_SECRET`, `CODE_PEPPER` und (nur für die Einrichtung) `ADMIN_SETUP_TOKEN` setzen.
5. Function-Region auf EU stellen (z. B. Frankfurt `fra1`).
6. Deployen. Jeder Push auf `main` baut automatisch neu; Branches erzeugen Preview-Deployments.

Alle Schritte mit Häkchen und Prüfungen nach dem Deployment: [`docs/RELEASE-CHECKLISTE.md`](docs/RELEASE-CHECKLISTE.md).

## Datenbank-Migrationen

- Das Schema steht in `src/db/schema.ts`. Nach jeder Änderung: `npm run db:generate` → neue SQL-Datei in
  `drizzle/` mit committen. Dateien in `drizzle/` nie von Hand ändern.
- Migrationen laufen **automatisch vor jedem Build** (`scripts/migrate.ts`, Teil von `npm run build`) –
  auf Vercel also gegen Turso, bevor die neue Version online geht.
- **Achtung:** Production und Preview nutzen dieselbe Turso-Datenbank. Ein Preview-Build eines Branches
  mit neuer Migration ändert damit sofort die **echte** Datenbank. Schemaänderungen daher nur
  rückwärtsverträglich bauen (neue Spalten mit Default, nichts umbenennen/löschen) und vorher eine
  Sicherung ziehen (Admin → Export → Sicherung oder Turso-Backup).
- Manuell (z. B. vorab prüfen): `npm run db:migrate` mit den passenden Variablen in `.env.local`.

## Fehlersuche

- **„CODE_PEPPER/SESSION_SECRET fehlt oder ist zu kurz“** – Variable fehlt oder hat online weniger als
  32 Zeichen bzw. noch den Beispielwert.
- **Uploads schlagen online fehl** – Blob-Store nicht verbunden (es gibt bewusst keinen Ausweich-Speicher).
- **Alle Gast-Codes ungültig** – `CODE_PEPPER` wurde geändert oder ist in Preview anders als in Production.
