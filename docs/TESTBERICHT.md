# Testbericht Phase 3 – Stresstest, Barrierefreiheit, Last

Stand: 15.12.2026 · Umgebung: Sandbox (4 Kerne, Linux), `next build` + `next start` (Next 16.5.1),
lokale SQLite-Datei (libSQL), Chromium (Playwright) Desktop + Mobil (Pixel 7).

## 1. Was getestet wurde

| Bereich | Tests | Datei |
| --- | --- | --- |
| Zusage – Randfälle (Unit) | 18: Frist-Grenze Europe/Berlin (MEZ/MESZ, Umstellungstage, ±1 ms), ungültige Kalendertage, feindliche Formulare (10 000 Zeichen, exakt Maximum, fehlende Felder, > 600 Felder / 31 Personen, manipulierte Feldnamen, Datei-Felder), Emoji/HTML/SQL/Nullbyte Hin- und Rückweg, fremde Person/fremder bzw. nicht eingeladener Programmpunkt, zu viele Begleitungen, Kind nicht erlaubt, 5× parallel derselbe Haushalt, 20 Haushalte parallel | `tests/unit/stress-rsvp.test.ts` |
| Uploads (Unit) | 15: HTML/SVG/PDF/GIF/ZIP/umbenannte Nicht-Bilder, Polyglott, abgeschnittenes JPEG, 0 Byte, Dekompressionsbomben (PNG 60 000², JPEG-SOF 65 000², 7072² > 50 MP), Speicherlimit exakt, 8 parallel bei Platz für 2, 35 parallel bei Stundenlimit 30 | `tests/unit/stress-uploads.test.ts` |
| Zusage (E2E) | 6: Frist läuft bei offenem Formular ab, manipulierte Formulare, riesige/feindliche Eingaben (kein Skript, kein Dialog), Doppelklick, zwei Tabs, Zurück-Button | `tests/e2e/stress-rsvp.spec.ts` |
| Login/Sitzung/Rechte (E2E) | 18: Schreibweisen, Rate-Limit (10 Fehlversuche → freundliche Sperre, andere IP frei), 7 Open-Redirect-Varianten (`//evil`, `https://evil`, `/\evil`, `%5C`, `javascript:`, …), Login-POST ohne JavaScript, abgelaufene Sitzung, gelöschter Haushalt, deaktivierter Admin, Gast auf 15 Admin-Seiten (keine Geheimnisse im HTML), Exporte als Gast/anonym, nachgespielte Admin-Actions, Blog/Upload ohne Recht, fremder Beitrag/fremdes Foto per manipulierter ID, nicht freigegebenes Foto über `/api/fotos/[id]` | `tests/e2e/stress-auth.spec.ts` |
| Admin (E2E) | 5: zwei Admins bearbeiten denselben Haushalt, Einladung entfernen löscht Zusagen, Haushalt löschen (Kaskade + sofort abgemeldet), letzter/eigener Admin nicht deaktivierbar (auch per manipulierter ID), Blog-Erfolgsmeldung | `tests/e2e/stress-admin.spec.ts` |
| Barrierefreiheit (E2E) | axe WCAG 2.2 AA auf 28 Seiten (öffentlich, Gast, Zusage mit Fehlern, 15 Admin-Seiten) × Desktop/Mobil; Reflow in 3 Modi; Zusage nur per Tastatur mit sichtbarem Fokus | `tests/e2e/a11y.spec.ts` |
| Last | Mischlast 200 Verbindungen (2 Szenarien) + 50 gleichzeitige Zusagen | `scripts/loadtest.ts` (`npm run test:load`) |

Hilfen: `tests/e2e/db.ts` (Testdaten direkt in der E2E-DB), `tests/e2e/attack.ts` (Server Action
mitschneiden und manipuliert nachspielen).

## 2. Ergebnis

| Prüfung | Ergebnis |
| --- | --- |
| `npm run check` (Lint, Typen, 271 Unit-Tests) | grün |
| `npm run build` | grün |
| `npm run test:e2e` (alle Specs, Desktop + Mobil) | grün |
| axe WCAG 2.2 AA, 28 Seiten × 2 Geräte | **0 Verstöße** (auch keine mittleren/geringen) |
| Reflow: Seitenzoom 200 % (640 px), Textzoom 200 % (Browser-Schrift 32 px bei 640 px), 320 px (WCAG 1.4.10) | 0 px horizontales Scrollen auf allen 28 Seiten (nach Fixes 9) |
| Zusage per Tastatur | vollständig bedienbar, Fokus immer sichtbar |
| Lasttest | bestanden (0 × 5xx), Details §4 |

## 3. Gefundene Fehler, Fixes, Tests

Jeder Fehler wurde zuerst mit einem roten Test nachgewiesen, dann klein behoben.

| # | Schwere | Fehler | Fix | Test |
| --- | --- | --- | --- | --- |
| 1 | **hoch** (DoS) | **Ein einziger** Formular-POST an `/login` ohne JavaScript (falscher Code, ohne Anmeldung möglich) ließ den Server in eine Endlosschleife laufen: 100 % CPU, keine Antworten mehr, `SIGTERM` wirkungslos. Ursache: im Client per `useMemo(() => loginWithCode.bind(null, next))` gebundene Action + `useActionState` beim MPA-Rendern (Next/React). | `next` als verstecktes Formularfeld statt `.bind()`; Server prüft weiter mit `safeNextPath` (`actions/auth.ts`, `LoginForm`, `LoginCard`, `QrLogin`). | stress-auth „Login-Formular-POST wie ohne JavaScript“ |
| 2 | hoch (lokal) | Parallele Schreib-Transaktionen auf der lokalen SQLite-Datei → sofort `SQLITE_BUSY` (2 Haushalte speichern gleichzeitig → einer scheitert). libSQL öffnet je Transaktion eine eigene Verbindung; ein Busy-Timeout blockiert die Event-Loop. | `src/db/local-gate.ts`: prozessweites FIFO-Tor nur für `file:`-URLs (Turso unverändert). | Unit „20 Haushalte parallel“, Lasttest 50 parallel |
| 3 | mittel | Upload-Rennen: 8 parallele Uploads bei Platz für 2 → alle 8 gespeichert; 35 parallel bei Stundenlimit 30 → 35. | Nach dem Ablegen Speicher- und Stundenlimit in einer Transaktion erneut prüfen; sonst Dateien löschen, freundliche Meldung (`uploads/service.ts`). | stress-uploads |
| 4 | mittel | Nullbytes kürzten Texte in SQLite stillschweigend („Null\0Byte“ → „Null“). | `\0` in Formulartexten entfernen (`rsvp/form.ts`, `form-state.ts`). | Unit Round-Trip, E2E feindliche Eingaben |
| 5 | mittel | Zusage-Frist verlor bei jedem Speichern der Einstellungen 59 s (23:59:59 → 23:59:00). | `deadlineLocalToDate` (Minute ohne Sekunden = Ende der Minute). | Unit Frist |
| 6 | gering | `2027-02-31` wurde als 3. März akzeptiert. | Ungültige Kalendertage → `null` (Formularfehler). | Unit Frist |
| 7 | mittel | Speichern nach Fristablauf zeigte **keine** Meldung (Status „deadline“ nicht dargestellt). | Hinweis „Die Frist für Antworten ist abgelaufen“ in `RsvpForm`. | E2E „Frist läuft ab …“ |
| 8 | mittel | Erfolgs-/Konfliktmeldungen verschwanden sofort (Admin-Haushalt, Blog bearbeiten): `key={version}` am ganzen Formular remountete auch den Status. | Nur die Felder über `<Fragment key=…>` neu aufbauen (HouseholdForm, PostEditor, GuestForms, PageEditor, AdminForms). | stress-admin |
| 9 | gering (A11y) | 320 px: Kopfzeile der Gästeseiten 3 px zu breit (Namen `nowrap`); Textzoom 200 %: „Datenschutzerklärung“ lief aus der Karte. | `SiteHeader` (Namen dürfen < 640 px umbrechen, kleinerer Abstand), `Heading` mit `break-words hyphens-auto`, `LegalPage` `min-w-0`. | a11y Reflow (3 Modi) |

Kein Befund (wie erwartet abgewiesen): fremde/nicht eingeladene IDs, zu viele Begleitungen, Kind,
manipulierte Version, HTML/Script/SQL in allen Textfeldern (escaped), Open Redirects, Gast auf
Admin-Routen/-Actions/-Exporten, Rechte für Blog/Upload, fremde Beiträge/Fotos, nicht freigegebene
Fotos (404), Dekompressionsbomben (`limitInputPixels`), falsche MIME-Typen, abgelaufene/gelöschte
Sitzungen, deaktivierter Admin, Doppelklick, zwei Tabs (Versionskonflikt mit Hinweis).

## 4. Lasttest (`npm run test:load`)

Gegen `next start` (ein Node-Prozess) mit lokaler SQLite-Datei; 60 Test-Haushalte mit eigener
Sitzung; 180 „Gast“-Verbindungen (Startseite → Blog → Zusage reihum) + 20 Verbindungen mit falschen
Codes (wechselnde IPs). Je Szenario 30 s.

| Szenario | Anfragen | 5xx | Fehler/Timeouts | p50 / p95 / p99 (ms) |
| --- | --- | --- | --- | --- |
| realistisch (Ø 1 Klick / 5 s je Verbindung ≈ 40 req/s) – Startseite | 360 | 0 | 0 | 982 / 1 734 / 1 896 |
| – Blog | 360 | 0 | 0 | 5 / 26 / 39 |
| – Zusage | 360 | 0 | 0 | 19 / 47 / 63 |
| – Login-Fehlversuch | 104 | 0 | 0 | 125 / 1 962 / 3 211 (ab 100 Fehlversuchen absichtlich +2 s) |
| Volllast (ohne Pause), alle Routen | 1 636 | 0 | 196 Timeouts > 30 s | Seiten p95 27–126, max 7,9 s |
| 50 gleichzeitige Zusagen (No-JS-POST) | 50 | 0 | 0 | p50 1 412 / p95 1 544; 50/50 in der DB, 100/100 Personen |

Bewertung: Kriterium „200 gleichzeitige Gäste ohne Fehler“ erfüllt (0 × 5xx, keine Fehler im
realistischen Szenario, alle Zusagen korrekt gespeichert). Unter **Volllast** ist ein einzelner
Node-Prozess mit ~50 req/s für angemeldete Seiten gesättigt (CPU-Profil: ~67 % Next/React-Rendern,
15 % GC, < 3 % Datenbank). Dabei werden dynamische Seiten **unfair** bedient: die meisten Antworten
kommen schnell, einzelne Verbindungen warten > 30 s. Das tritt auch auf `/login` ohne Datenbank auf,
nicht aber auf der statischen Seite `/impressum` (760 req/s, fair) – es liegt also im
Streaming-Rendering von Next, nicht im App-Code. Gästeseiten sind 140–300 KB HTML (zwei RSC-Payloads
durch Partial Prerendering).

## 5. Einschränkungen und offene Punkte

- **SQLite ≠ Turso:** Der Lasttest läuft nur lokal (Skript verweigert Turso/Production). Auf Turso
  serialisiert der Server die Schreiber; Latenzen (Netz zur DB) und Parallelität in Production sind
  nicht gemessen. `local-gate.ts` greift nur für `file:`-URLs.
- **Vercel ≠ `next start`:** In Production verteilen Function-Instanzen die Last; die Sättigung eines
  Prozesses (§4) ist dort so nicht zu erwarten. Empfehlung: vor dem Versand der Einladungen einen
  kurzen Lasttest gegen eine Preview mit Turso-Kopie (nicht Production).
- **Rate-Limit-Tests** setzen `x-real-ip` selbst – lokal fälschbar; in Production setzt Vercel den
  Header. Die globale Bremse (100/200 Fehlversuche) wurde nur im Lasttest berührt.
- **Frist und Zeitumstellung:** Nicht existierende Ortszeiten (Frühjahr, 02:30) werden nach vorn
  verschoben, doppelte (Herbst) nehmen die Winterzeit – dokumentiert in den Unit-Tests.
- **Ohne JavaScript** bleibt `/login` beim Lade-Platzhalter (Suspense-Streaming braucht JS); das
  Formular selbst funktioniert per POST (Test #1). Laut SECURITY.md ist JS-freie Nutzung kein Ziel.
- axe prüft nur automatisch Erkennbares; Screenreader-Durchgang (NVDA/VoiceOver) steht aus.
