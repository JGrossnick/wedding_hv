# Abnahme Phase 4 – Anforderungen A1–A15 und Logik-Regeln 1–7

Stand: 15.12.2026 · Rolle: Kontrolle · Grundlage: `docs/PLAN.md` (§1, Logik-Regeln, §5 DoD, §8
Entscheidungen), `docs/SECURITY.md`, `docs/TESTBERICHT.md`, `docs/DATENMODELL.md`.

Geprüft wurde der Code (statisch, Datei:Zeile) und der Nachweis durch automatisierte Tests.
Testläufe am Ende dieser Phase: `npm run check` (Lint, Typen, Unit), `npm run build`,
`npx playwright test` (Desktop + Mobil) – Zahlen in §4.

**Bewertung:** *erfüllt* = umgesetzt und durch Tests abgedeckt · *teilweise* = umgesetzt, aber ein
Teil lässt sich erst nach dem Deployment prüfen oder ist bewusst eingeschränkt · *offen* = fehlt.

## 1. Ergebnis auf einen Blick

| | erfüllt | teilweise | offen |
|---|---|---|---|
| Anforderungen A1–A15 | 13 | 2 (A12, A14) | 0 |
| Logik-Regeln 1–7 | 7 | 0 | 0 |

**Freigabe-Empfehlung:** Freigabe für Phase 5 (Release), sobald die Punkte der
[Release-Checkliste](RELEASE-CHECKLISTE.md) abgehakt sind. Die beiden „teilweise“ hängen an Prüfungen,
die nur online bzw. von Menschen gemacht werden können (Kosten-/Limit-Kontrolle auf Vercel/Turso,
Screenreader-Durchgang).

## 2. Anforderungen A1–A15

| # | Anforderung | Umsetzung (Datei:Zeile) | Test | Ergebnis |
|---|---|---|---|---|
| A1 | Ohne Login nichts sichtbar außer Login, Datenschutz, Impressum | Proxy: `src/proxy.ts:12` (öffentliche Pfade), `:25` (Umleitung/401); echte Prüfung in der DAL `src/lib/dal.ts:55` (`requireViewer`), jede Gästeseite ruft sie zuerst, z. B. `src/app/(site)/layout.tsx:28`, `src/app/(site)/page.tsx:27`; Fotos `src/lib/photos.ts:26`; `'use cache'` nur mit Schlüssel `src/lib/cache-guard.ts` | `e2e/access.spec.ts` (alle Seiten → `/login`, `/api` → 401, gefälschtes Cookie ohne Inhalte), `e2e/security.spec.ts` (F1), `unit/request-helpers.test.ts` (Proxy), `unit/security-audit.test.ts` (F1, F3) | erfüllt |
| A2 | Login nur mit Code pro Haushalt, einfach tippbar, alternativ QR | Code-Format `src/lib/auth/codes.ts:28` (5 Ziffern), Erzeugung `:34`, tolerante Eingabe `:86`; Login `src/lib/dal-core.ts:259`; QR-Seite `src/app/l/QrLogin.tsx:25-30` (Code nur im `#`, sofort aus der Adresse entfernt); Druckbogen `src/app/admin/(print)/codes/druck/page.tsx`, QR-Ziel `src/lib/admin/public-url.ts:9` | `unit/auth-codes.test.ts`, `unit/dal.test.ts` („Gast-Login“), `e2e/login.spec.ts` (Schreibweisen, QR, `?next`), `e2e/phase2b.spec.ts` (Druckansicht), `e2e/stress-auth.spec.ts` | erfüllt |
| A3 | Rollen Admin (eigenes Passwort je Person) und Gast | Getrennte Tabellen `admins`/`households` (`src/db/schema.ts`); Admin-Login Name + Passwort `src/lib/dal-core.ts:286` (scrypt, Dummy-Prüfung gegen Timing); Erst-Einrichtung `src/app/actions/auth.ts:100` + `dal-core.ts:327`; weitere Admins `src/lib/admin/admins.ts:23`; Passwortwechsel `src/lib/admin/admins.ts` (`changeOwnPassword`, jetzt mit Rate-Limit) | `unit/dal.test.ts` (Admin-Login, Setup parallel), `unit/admin-admins.test.ts`, `e2e/admin.spec.ts`, `e2e/stress-admin.spec.ts` | erfüllt |
| A4 | Gäste lesen + eigene Zusage; Zusatzrechte Blog/Fotos pro Haushalt | Flags `households.can_post/can_upload`; Prüfung `src/lib/dal-core.ts:67` (`hasPermission`), `src/lib/dal.ts:86` (`requirePermission`), bei jedem Request frisch aus der DB; Vergabe im Admin `src/app/admin/(panel)/gaeste/actions.ts:92` | `unit/dal.test.ts` („Rechte … frisch aus der DB“), `unit/admin-posts.test.ts`, `unit/uploads.test.ts`, `e2e/stress-auth.spec.ts` (Blog/Upload ohne Recht) | erfüllt |
| A5 | Reiter Home, Blog, Location, Fotos, Zusage (+ Admin) | `src/components/layout/navigation.ts:5-9` (Gäste), `:24-32` (Admin) | `e2e/smoke.spec.ts`, `e2e/a11y.spec.ts` (alle Seiten werden aufgerufen) | erfüllt |
| A6 | Zusage pro Person: zu/ab, Begleitung, Kinder, Essen, Allergien, Freitext; änderbar bis Frist | Formular `src/app/(site)/zusage/RsvpForm.tsx`; Parser `src/lib/rsvp/form.ts:56`; Regeln `src/lib/rsvp/rules.ts:59`; Speichern in einer Transaktion `src/lib/rsvp/store.ts:70`; Action `src/app/(site)/zusage/actions.ts:15`; Einwilligung Allergien `rules.ts:124-129`, gespeichert nur mit Allergien `rules.ts:167` | `unit/rsvp-rules.test.ts`, `unit/rsvp-store.test.ts`, `unit/stress-rsvp.test.ts`, `e2e/rsvp.spec.ts`, `e2e/stress-rsvp.spec.ts` | erfüllt |
| A7 | Programmpunkte flexibel; Zusage passt sich an (Einladung je Haushalt × Programmpunkt) | Programmpunkte `src/lib/admin/events.ts:36-66`; Einladungen `src/lib/admin/households.ts:128` (`setInvitations`, löscht Zusagen entfernter Einladungen); Zusage nur für eingeladene Punkte mit `rsvp_enabled` `src/lib/rsvp/store.ts:40-55`, `rules.ts:85-86`; Info-Punkte ohne Zusage | `unit/admin-households.test.ts` („Einladung entfernen löscht Zusagen“), `unit/rsvp-rules.test.ts` (Info-Punkte), `unit/rsvp-store.test.ts` (Aufräumen), `e2e/stress-admin.spec.ts` | erfüllt |
| A8 | Blog CRUD mit Bildern | `src/lib/admin/posts.ts:79` (anlegen), `:101` (bearbeiten), `:134` (löschen), Titelbild nur freigegebene Fotos `:73`; Markdown ohne HTML, Bilder nur `/api/fotos/<id>` `src/components/content/Markdown.tsx:17`; Admin `src/app/admin/(panel)/blog/`, Gäste `src/app/(site)/blog/neu`, `…/[slug]/bearbeiten`; **neu:** Bearbeiten-Link auf der Detailseite `src/app/(site)/blog/[slug]/page.tsx:30-33, 49-55, 72-77` | `unit/admin-posts.test.ts`, `e2e/phase2b.spec.ts` (Gast schreibt Beitrag, Bearbeiten-Link nur für Autor:in), `e2e/security.spec.ts` (fremde Beiträge), `e2e/stress-admin.spec.ts` | erfüllt |
| A9 | Fotos: Upload Admin + berechtigte Gäste, automatische Verkleinerung, Moderation | Upload `src/lib/uploads/service.ts:67`; Magic Bytes `src/lib/uploads/image.ts:28`; Neucodierung WebP ohne EXIF `image.ts:54`; Browser-Verkleinerung `src/components/photos/resize.ts`; Moderation `src/app/admin/(panel)/fotos/actions.ts:17`; Auslieferung nur mit Sitzung `src/lib/photos.ts:26` | `unit/uploads.test.ts`, `unit/stress-uploads.test.ts`, `e2e/phase2b.spec.ts` (Upload → Freigabe → Galerie), `e2e/stress-auth.spec.ts` (nicht freigegebenes Foto 404) | erfüllt (HEIC siehe §5, behoben) |
| A10 | Alle Inhalte als Platzhalter, im Admin änderbar | Einstellungen `src/db/settings-keys.ts:29-121` (Defaults = Platzhalter, ungültig → Default); Speichern `src/lib/admin/settings.ts:16`; Seiten `src/lib/admin/settings.ts:61`, Admin `src/app/admin/(panel)/inhalte/`, `…/einstellungen/` | `unit/settings-keys.test.ts`, `unit/admin-misc.test.ts` („Einstellungen speichern“), `e2e/a11y.spec.ts` (Admin-Seiten) | erfüllt |
| A11 | Design hell, minimalistisch; Farben/Schriften als Tokens | Tokens `src/app/globals.css:20-30` (`--color-*`, Standardpalette abgeschaltet), Schriften selbst gehostet `src/app/layout.tsx` (`next/font`); Beschreibung `docs/DESIGN.md` | `e2e/a11y.spec.ts` (Kontraste per axe) | erfüllt |
| A12 | Nur Deutsch, barrierearm (WCAG 2.2 AA) | `lang="de"` `src/app/layout.tsx:48`; alle Texte deutsch, du-Form; Reflow-/Fokus-Fixes (TESTBERICHT #9) | `e2e/a11y.spec.ts`: axe auf 28 Seiten × 2 Geräte, 0 Verstöße; Reflow 3 Modi; Zusage per Tastatur | **teilweise** – automatisch geprüft ist alles grün; Screenreader-Durchgang (NVDA/VoiceOver) und Lighthouse-Wert (DoD ≥ 95) stehen aus |
| A13 | Admin-Dashboard: Zusagen, Essen, Allergien, offene Antworten, CSV-Export | Dashboard `src/app/admin/(panel)/page.tsx`, Abfragen `src/lib/stats/queries.ts`, `src/lib/stats/dashboard.ts:30`; Exporte `src/lib/stats/exports.ts:29` (Gästeliste, Catering namentlich/anonym, Sicherung), Route `src/app/api/admin/export/[art]/route.ts:11`; Allergien nur mit Einwilligung `src/lib/stats/queries.ts:256`, `src/lib/stats/catering.ts:60-63` | `unit/stats.test.ts`, `unit/stats-export.test.ts`, `unit/csv.test.ts`, `e2e/dashboard-export.spec.ts` | erfüllt |
| A14 | Kostenlos: Vercel Hobby + Turso Free + Vercel Blob | Keine kostenpflichtigen Dienste im Code; `vercel.json` nur Build; Speicher-Obergrenze 800 MB (< 1 GB Blob) `src/db/settings-keys.ts:86-90`; Upload ≤ 4 MB `src/lib/uploads/image.ts:23` (Vercel-Limit 4,5 MB); kein Tracking | `unit/stress-uploads.test.ts` (Speicherlimit), Lasttest (TESTBERICHT §4) | **teilweise** – Limits/Kosten lassen sich erst im echten Vercel-/Turso-Konto bestätigen (Release-Checkliste) |
| A15 | Später leicht änderbar: Struktur, Doku, Tests, Migrationen | Klare Schichten (`src/lib/*` ohne Request, DAL, Actions); Migrationen `drizzle/` (laufen beim Build `scripts/migrate.ts`); Doku `README.md`, `docs/ADMIN-ANLEITUNG.md`, `docs/RELEASE-CHECKLISTE.md`, `docs/*.md`; 273 Unit- + 151 E2E-Tests (+3 planmäßig übersprungen) | `npm run check`, `npm run test:e2e` | erfüllt |

## 3. Logik-Regeln 1–7

| # | Regel | Umsetzung (Datei:Zeile) | Test | Ergebnis |
|---|---|---|---|---|
| 1 | Jede Datenabfrage über die DAL; ohne Sitzung keine Daten | `src/lib/dal.ts:49-90` (`getSession` → `lookupSession` `dal-core.ts:76`); Proxy nur optimistisch; Route Handler `src/lib/stats/http.ts:41`, `src/lib/photos.ts:26`; Cache-Funktionen nur mit Schlüssel (`cache-guard.ts`, Audit F1) | `unit/dal.test.ts`, `unit/security-audit.test.ts` (Muster aller Cache-Funktionen), `e2e/access.spec.ts`, `e2e/security.spec.ts`, `e2e/stress-auth.spec.ts` (15 Admin-Seiten als Gast, Exporte) | erfüllt |
| 2 | Gast sieht/ändert nur Zusage seines Haushalts, nur eingeladene Programmpunkte | Haushalt nur aus der Sitzung `src/app/(site)/zusage/actions.ts:16, 28`; Prüfung `src/lib/rsvp/rules.ts:70-86`; alle Schreibzugriffe zusätzlich an `household_id` gebunden `src/lib/rsvp/store.ts:118-138` | `unit/rsvp-rules.test.ts` („Logik-Regel 2“), `unit/rsvp-store.test.ts` (fremder Haushalt, nicht eingeladener Punkt), `unit/stress-rsvp.test.ts` („Missbrauch“), `e2e/security.spec.ts` | erfüllt |
| 3 | Nach der Frist nur lesbar (serverseitig) | `src/lib/rsvp/rules.ts:53-61` (vor allen anderen Prüfungen), Frist frisch aus der DB `zusage/actions.ts:24-30`; Anzeige nur lesend `src/app/(site)/zusage/page.tsx:55`; Admin darf stellvertretend weiter ändern (`gaeste/actions.ts:189`) | `unit/rsvp-rules.test.ts` („Logik-Regel 3“), `unit/rsvp-store.test.ts` („Frist“), `unit/stress-rsvp.test.ts` (Grenze ±1 ms, Sommer-/Winterzeit), `e2e/stress-rsvp.spec.ts` („Frist läuft bei offenem Formular ab“) | erfüllt |
| 4 | Begleitpersonen/Kinder nur bis zum Maximum des Haushalts | `src/lib/rsvp/rules.ts:90-109` (`max_companions`, `children_allowed`, max. 8 selbst angelegte Kinder) | `unit/rsvp-rules.test.ts` („Logik-Regel 4“), `unit/stress-rsvp.test.ts`, `e2e/rsvp.spec.ts` („bis zum Maximum“) | erfüllt (Kinder: „erlaubt ja/nein“ statt Zahl – so im Datenmodell entschieden) |
| 5 | Blog/Upload nur mit Recht; Gäste nur eigene Beiträge, Admins alles | `src/lib/admin/posts.ts:50` (`canEditPost`), `:80`, `:114`, `:141`; Fotos `src/lib/uploads/service.ts:70, 152`; Actions `src/app/actions/posts.ts:39`, `src/app/actions/photos.ts:17-24` | `unit/admin-posts.test.ts` („Rechte“), `unit/uploads.test.ts`, `unit/dal.test.ts`, `e2e/security.spec.ts`, `e2e/stress-auth.spec.ts` | erfüllt |
| 6 | Gleichzeitige Änderungen: Versionsprüfung + Hinweis | `src/lib/rsvp/rules.ts:64, 80-82`; `UPDATE … WHERE version = ?` in einer Transaktion `src/lib/rsvp/store.ts:84-114`; Admin-Formulare `src/lib/admin/households.ts:100-121`; Hinweis + Neuladen `zusage/actions.ts:38-41` | `unit/rsvp-store.test.ts` (Konflikt, auch bei Version 0), `unit/stress-rsvp.test.ts` (5× parallel), `unit/admin-households.test.ts`, `e2e/rsvp.spec.ts` (zwei Geräte), `e2e/stress-rsvp.spec.ts` (zwei Tabs, Doppelklick), `e2e/stress-admin.spec.ts` | erfüllt |
| 7 | Fotos: nur Bildformate, max. Dateigröße, Speicher-Obergrenze unter Blob-Limit | Magic Bytes `src/lib/uploads/image.ts:28`, Pixel-Limit 50 MP; Größe `service.ts:73`; Speicher vor/nach Verarbeitung und in der Transaktion `service.ts:84-114` | `unit/uploads.test.ts`, `unit/stress-uploads.test.ts` (Polyglotte, Bomben, exaktes Limit, 8 parallel), `unit/security-audit.test.ts` | erfüllt |

## 4. Code-Review Phase 4 – Funde und Fixes

Geprüft: Zusage (Frist, Versionen, Begleitung/Kinder, Einwilligung), DAL/Rechte in allen Actions und
Route Handlern, Löschfristen (`src/lib/retention/`), Exporte (`src/lib/stats/`), Blog/Fotos.
Jeder Fehler zuerst mit rotem Test nachgewiesen, dann klein behoben.

| # | Schwere | Fund | Fix | Test |
|---|---|---|---|---|
| K1 | niedrig (Sicherheit, Audit F9) | Passwortwechsel prüfte das aktuelle Passwort ohne Rate-Limit – wer eine Admin-Sitzung übernimmt, konnte das Passwort beliebig oft raten und so das Konto dauerhaft kapern. | `changeOwnPassword` (`src/lib/admin/admins.ts`) prüft vorher `checkLoginRateLimit(…, "admin", ipHash)` und zählt falsche Passwörter als Admin-Fehlversuch (5 / 15 min pro IP). Action übergibt `currentIpHash()` und zeigt die Sperrmeldung (`src/app/admin/(panel)/einstellungen/actions.ts`). | `unit/admin-admins.test.ts` „Fehlversuche zählen wie Admin-Logins, danach gesperrt (Audit F9)“ |
| K2 | gering (Text) | Gesperrter Admin-Login/-Setup zeigte den Gast-Hinweis „Den Code findest du auf deiner Einladungskarte“ bzw. „melde dich beim Brautpaar“. | `rateLimitMessage(decision, kind)` (`src/lib/auth/rate-limit.ts`), `dal-core.ts` übergibt die Login-Art. | `unit/auth-rate-limit.test.ts` „verweist nur Gäste auf die Einladungskarte“ |
| K3 | – (offener Punkt, Funktion) | Blog-Detailseite hatte keinen Bearbeiten-Link für die Autorin/den Autor. | Link „Beitrag bearbeiten“ nur, wenn `loadEditablePost` (ungecacht, prüft Recht + Besitz) einen Treffer liefert; Admins → `/admin/blog/<id>`. | `e2e/phase2b.spec.ts` (Link für Autor:in, kein Link für Gast ohne Recht) |

Ohne Befund geprüft: Frist vor allen anderen Regeln und frisch aus der DB; Version wird in derselben
Transaktion hochgezählt (auch erste Antwort); fehlende/zusätzliche Personen → Konflikt bzw. Ablehnung;
Begleitungen zählen entfernte Personen nicht mit; Einwilligung Pflicht bei jeder nicht leeren Allergie
(auch Begleitpersonen), wird ohne Allergien gelöscht; Statistik/Exporte zeigen Allergien nur mit
Einwilligung; Catering zählt nur Zugesagte mit Einladung und `rsvp_enabled`; Löschfristen nach
Ortsdatum, Löschung nur mit doppelter Bestätigung, Dateien vor DB (wiederholbar); jede Action ruft
zuerst die DAL; Exporte 401/403.

Testzahlen nach den Fixes: **273 Unit-Tests** (vorher 271) grün, `npm run build` grün, **154 E2E-Tests** (151 bestanden, 3 planmäßig übersprungen: Reflow nur auf Desktop)
(Desktop + Mobil) grün.

## 5. Bewertete offene Punkte (nicht geändert)

| Punkt | Bewertung | Empfehlung |
|---|---|---|
| **HEIC-Uploads** | **Behoben (15.12.2026):** Der Server dekodiert HEIC jetzt selbst (`heic-decode`/libheif als WebAssembly, Größenprüfung vor dem Dekodieren) und codiert wie alle Fotos als WebP ohne Metadaten neu. Test: `unit/uploads-heic.test.ts`. | Grenze: HEIC-Dateien über ca. 3,8 MB kann nur Safari vorher verkleinern. |
| **JS-freie Admin-Formulare** | Admin-Formulare nutzen `useActionState`/Client-Komponenten (Bestätigungsdialoge, Vorschau, Upload). Ohne JavaScript funktionieren sie nur eingeschränkt. Laut SECURITY.md ist JS-freie Nutzung kein Ziel; Admins nutzen aktuelle Browser. | Akzeptieren, kein Handlungsbedarf für v1.0. |
| Zusage nach Admin-Änderung bei offenem Formular | Löscht ein Admin eine Person oder eine Einladung, während ein Gast das Formular offen hat, lehnt der Server ab („Diese Angaben passen nicht zu deiner Einladung. Bitte lade die Seite neu.“) – korrekt und sicher, aber ohne automatisches Neuladen wie beim Versionskonflikt. Eine Admin-Änderung am Essenswunsch einer Person kann von einem offenen Gast-Formular überschrieben werden (letzte Speicherung gewinnt). | Gering; akzeptieren. Admins ändern Personen möglichst vor dem Versand der Einladungen. |
| Eingeladener Haushalt ohne Personen | `/zusage` zeigt „Keine Zusage nötig“, das Dashboard zählt den Haushalt aber als offen. | Beim Anlegen immer mindestens eine Person eintragen (steht in der Admin-Anleitung). |
| Kinder: „erlaubt ja/nein“ statt Höchstzahl | Gäste dürfen bis zu 8 Kinder selbst eintragen, wenn Kinder erlaubt sind. Bewusste Entscheidung im Datenmodell. | Akzeptieren; Admin sieht alle Personen in der Gästeliste. |
| DoD „Lighthouse ≥ 95“ | Nicht gemessen; axe meldet 0 Verstöße. | Nach dem Deployment einmal Lighthouse auf Login, Startseite, Zusage laufen lassen. |
| Gemeinsame Datenbank für Production und Preview | Laut Koordinator nutzen Production und Preview dieselbe Turso-DB. Folgen: `CODE_PEPPER` muss identisch sein; **jeder Preview-Build führt Migrationen auf der echten DB aus**; der Seed darf dort nie laufen. | Siehe Release-Checkliste („Datenbank & Secrets“). |

## 6. Definition of Done (PLAN §5) – Stand

- [x] A1–A15 abgenommen (13 erfüllt, 2 teilweise mit Prüfung nach dem Deployment)
- [x] Logik-Regeln 1–7 durch automatisierte Tests abgedeckt, `npm run check` grün
- [x] Kein Zugriff auf Inhalte/Fotos/API ohne Sitzung (automatisiert geprüft)
- [~] Barrierefreiheit: axe 0 Verstöße; Lighthouse-Wert und Screenreader-Test stehen aus
- [x] Lasttest 200 gleichzeitige Gäste ohne Fehler (lokal, TESTBERICHT §4)
- [x] README + Admin-Anleitung
- [ ] Online-Smoke-Test auf Vercel (Phase 5, Release-Checkliste)

**Nachtrag 15.12.2026:** Admin-Änderungen an Personen, Einladungen oder Haushaltsdaten zählen jetzt auch die
Version des Zusageformulars hoch. Ein beim Gast offenes Formular meldet dann einen Konflikt, statt die
Admin-Änderung (z. B. Essenswunsch) zu überschreiben. Test: `unit/rsvp-store.test.ts`.
