@AGENTS.md

# Projektregeln `wedding_hv`

Private Hochzeitswebsite (Deutsch). Anforderungen & Architektur: `docs/PLAN.md` (A1–A15, Logik-Regeln 1–7). Recherche: `docs/RECHERCHE.md`.

## Stack
Next.js 16 App Router (Cache Components **aktiv**), React 19, TypeScript strict, Tailwind CSS 4, Drizzle ORM + libSQL (Turso; lokal `file:local.db`), zod 4, Vercel Blob (**privater** Store, OIDC über `BLOB_STORE_ID`), Vitest, Playwright.

**Next.js 16 weicht vom Trainingswissen ab.** Vor dem Schreiben von Routing-/Auth-/Caching-Code die passende Doku in `node_modules/next/dist/docs/` lesen, insbesondere:
- `app/guides/authentication-with-cache-components.md`, `app/guides/authentication.md`, `app/guides/data-security.md`
- `app/api-reference/file-conventions/proxy.md` (`middleware.ts` heißt jetzt `proxy.ts`)
- `app/guides/forms.md`, `app/guides/content-security-policy.md`

## Verzeichnisse
- `src/app/` – Routen. Geschützte Seiten in einer Route-Group `(site)`, Admin unter `admin/`, öffentlich nur `login`, `l` (QR), `datenschutz`, `impressum`.
- `src/lib/` – Logik. `src/lib/dal.ts` ist die **einzige** Stelle für Sitzungs- und Rechteprüfung.
- `src/db/` – `schema.ts`, `client.ts`, `config.ts`. Migrationen in `drizzle/` (generiert, nie von Hand ändern).
- `src/components/ui/` – Design-System-Bausteine; `src/components/` – zusammengesetzte Komponenten.
- `tests/unit/` (Vitest), `tests/e2e/` (Playwright).

## Harte Regeln
1. Keine Daten ohne Sitzung: jede Server Component / Server Action / Route Handler holt Daten über die DAL. Der Proxy prüft nur optimistisch.
2. Jede Server Action validiert Eingaben mit zod und prüft Rechte **serverseitig** (UI-Ausblenden reicht nie).
3. Gast-Codes nur als HMAC-Hash speichern; Admin-Passwörter mit scrypt. Keine Secrets im Code, in Logs oder Tests (Testwerte aus `.env.example`).
4. Schemaänderung ⇒ `npm run db:generate` und Migration committen. Migrationen laufen beim Build automatisch.
5. Alle UI-Texte Deutsch, du-Form, freundlich. Barrierefreiheit: WCAG 2.2 AA, Grundschrift ≥ 18 px, Klickflächen ≥ 44 px, sichtbarer Fokus, Labels an allen Feldern.
6. Inhalte (Namen, Datum, Texte) nie hart codieren – aus `settings`/`pages` laden; Platzhalter nur in Seed-Daten.
7. Kein Tracking, keine externen Ressourcen zur Laufzeit (Fonts via `next/font`, selbst gehostet).
8. Vor jedem Commit: `npm run check` grün; bei UI-/Flow-Änderungen zusätzlich `npm run test:e2e`.

## Befehle
`npm run dev` · `npm run check` (lint+typecheck+unit) · `npm run test:e2e` (in Sandbox: `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium`) · `npm run db:generate` · `npm run db:migrate` · `npm run build`
