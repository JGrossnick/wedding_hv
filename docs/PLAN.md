# Schritt 2 – Release-Plan: Hochzeitswebsite `wedding_hv` v1.0

**Ziel:** eine releasefertige, passwortgeschützte Hochzeitswebsite (CRUD) auf Vercel, Code in `JGrossnick/wedding_hv`.

## 1. Anforderungen (aus der Abstimmung)
| # | Anforderung |
|---|---|
| A1 | Ohne Login ist **nichts** sichtbar außer Login-Seite, Datenschutz, Impressum. |
| A2 | Login nur mit **persönlichem Code pro Haushalt** (kein Username), einfach tippbar, alternativ **QR-Code**. |
| A3 | Rollen: **Admin** (Brautpaar, Trauzeuge, Trauzeugin – eigenes Admin-Passwort je Person) und **Gast**. |
| A4 | Gäste: lesen, eigene Zusage abgeben/ändern. Zusatzrechte pro Haushalt vergebbar: **Blog schreiben**, **Fotos hochladen**. |
| A5 | Reiter: **Home, Blog, Location, Fotos, Zusage** (+ Admin-Bereich). |
| A6 | Zusage pro Person: zu/ab, Begleitung, Kinder, Essenswunsch, Allergien/Unverträglichkeiten, Freitext; änderbar bis **Frist**. |
| A7 | **Programmpunkte** flexibel im Admin anlegbar; Zusage passt sich an (Einladung pro Haushalt und Programmpunkt). |
| A8 | Blog: Artikel anlegen, bearbeiten, löschen (CRUD), mit Bildern. |
| A9 | Fotos: Upload durch Admins und berechtigte Gäste, automatische Verkleinerung, Moderation durch Admin. |
| A10 | Alle Inhalte (Texte, Namen, Datum, Location) als **Platzhalter**, im Admin änderbar. |
| A11 | Design hell, minimalistisch, an Hochzeitsseiten orientiert; Farben/Schriften als Tokens (spätere Anpassung an Einladungskarte). |
| A12 | Nur Deutsch. Barrierearm (WCAG 2.2 AA). |
| A13 | Admin-Dashboard: Statistiken zu Zusagen, Essen, Allergien, offene Antworten, CSV-Export. |
| A14 | Kostenlos: Vercel Hobby + Turso Free + Vercel Blob. |
| A15 | Später leicht änderbar: saubere Struktur, Doku, Tests, Migrationen. |

## 2. Architektur
```
Browser ──► Vercel (Next.js 16)
              proxy.ts            → ohne Sitzungs-Cookie: Umleitung auf /login
              app/(geschützt)/*   → Server Components, Daten über DAL
              Server Actions      → alle Schreibvorgänge (zod-validiert, Rechte geprüft)
              /api/foto/[id]      → liefert Fotos nur nach Sitzungsprüfung
              lib/dal.ts          → EINZIGE Stelle für Sitzung + Berechtigungen
          ──► Turso (SQLite)      → alle Daten (lokal: SQLite-Datei)
          ──► Vercel Blob         → Fotodateien (verkleinert, WebP)
```

### Login-Konzept
- **Gast-Code:** `WORT-12345` (deutsches Wort aus kuratierter Liste, 4 Ziffern), z. B. `SONNE-48217`. Eingabe tolerant: Groß/klein egal, Leerzeichen/Bindestrich egal. Ca. 2 Mio. Kombinationen + Rate-Limiting.
- **QR-Code:** `https://<domain>/l#SONNE-48217` → Seite liest den Code aus dem `#`-Teil (gelangt nicht in Server-Logs) und loggt automatisch ein. Admin kann alle QR-Codes als **Druckbogen (PDF/Druckansicht)** erzeugen.
- **Admin-Login:** eigenes Feld auf `/admin/login`, persönliches langes Passwort je Admin (scrypt-Hash).
- **Speicherung:** Codes nur als HMAC-SHA256 (mit geheimem Pepper) → auch bei Datenleck nicht lesbar. Klartext-Code nur bei Erzeugung sichtbar bzw. verschlüsselt für den Druckbogen.
- **Sitzung:** zufälliges Token im `httpOnly`-Cookie, in DB gespeichert (widerrufbar, z. B. Code neu erzeugen → alte Sitzungen ungültig). Gäste 180 Tage, Admins 14 Tage.
- **Rate-Limit:** max. 10 Fehlversuche / 15 min pro IP, globale Bremse bei Massenversuchen; freundliche Fehlermeldung.

### Datenmodell (Entwurf – wird vom Data Scientist finalisiert)
- `households` (Einladung: Anzeigename, Code-Hash, Rolle, Rechte `can_post`/`can_upload`, max. Begleitpersonen, Kinder erlaubt)
- `guests` (Person: Vorname, Name, Kind ja/nein, Begleitung ja/nein, gehört zu Haushalt)
- `events` (Programmpunkt: Titel, Zeit, Ort, Beschreibung, Reihenfolge)
- `household_events` (welcher Haushalt ist zu welchem Programmpunkt eingeladen)
- `rsvps` (Person × Programmpunkt: zu/ab/offen, geändert am)
- `guest_details` (Essenswunsch, Allergien), `household_messages` (Freitext)
- `posts` (Blog: Titel, Slug, Markdown, Titelbild, Autor, veröffentlicht)
- `photos` (Blob-URL, Vorschau, Größe, Uploader, Album, freigegeben)
- `pages` (editierbare Inhalte: Home, Location, Datenschutz, Impressum)
- `settings` (Brautpaar-Namen, Datum, Zusage-Frist, Upload-Limits)
- `admins`, `sessions`, `login_attempts`, `audit_log`

### Logik-Regeln (müssen durch Tests abgesichert sein)
1. Jede Datenabfrage läuft über die DAL; ohne gültige Sitzung keine Daten.
2. Ein Gast sieht/ändert nur die Zusage **seines** Haushalts und nur für Programmpunkte, zu denen er eingeladen ist.
3. Nach der Frist: Zusage nur noch lesbar (serverseitig erzwungen, nicht nur im UI).
4. Begleitpersonen/Kinder nur bis zum Maximum des Haushalts.
5. Blog/Foto-Upload nur mit entsprechendem Recht; Gäste bearbeiten/löschen nur eigene Beiträge, Admins alles.
6. Gleichzeitige Änderungen (zwei Handys eines Haushalts): letzte gültige Speicherung gewinnt, mit Versionsprüfung + Hinweis.
7. Fotos: nur Bildformate, max. Dateigröße, Speicher-Obergrenze unterhalb des Blob-Limits.

### Seiten
`/login`, `/l` (QR), `/` Home (Namen, Datum, Countdown, Zusage-Hinweis), `/blog`, `/blog/[slug]`, `/location`, `/fotos`, `/zusage`, `/datenschutz`, `/impressum`,
`/admin` (Dashboard), `/admin/gaeste`, `/admin/codes` (QR-Druckbogen), `/admin/programm`, `/admin/blog`, `/admin/fotos`, `/admin/inhalte`, `/admin/einstellungen`, `/admin/export`.

## 3. Agenten-Team & Verantwortung
| Agent | Aufgabe | Liefert |
|---|---|---|
| **Koordinator** | Projektgerüst, Konventionen, Reihenfolge, Zusammenführen der Ergebnisse, Git | Repo-Struktur, CI, Integration |
| **Data Scientist** | Datenmodell, Schema, Migrationen, Seed-Daten, Statistik-Abfragen, Admin-Dashboard, CSV-Export | `db/`, Dashboard |
| **Frontend Designer** | Design-System (Tokens, Typografie, Farben), Layout, Navigation, Komponenten, Barrierefreiheit | `components/ui`, Styles |
| **Web Developer** | Login/Sitzungen, DAL, Server Actions, alle Seiten & CRUD, Foto-Upload | `app/`, `lib/` |
| **Security & Datenschutz** | Review Login/Rate-Limit/Rechte, Header, XSS, Datenschutz- & Impressums-Texte (Platzhalter), Löschkonzept | Audit-Bericht + Fixes |
| **Stress-Tester** | Unit-, E2E- (Playwright) und Lasttests, Randfälle (Frist, Gleichzeitigkeit, falsche Eingaben), Barrierefreiheits-Scan (axe) | Testsuite + Bericht |
| **Kontrolle** | Abnahme gegen Anforderungen A1–A15 und Logik-Regeln 1–7, Code-Review, Release-Checkliste | Abnahmeprotokoll |

Hinweis: Subagenten können selbst keine weiteren Agenten starten. Die **Koordinator-Rolle übernimmt daher die Hauptsitzung (ich)**; alle anderen Rollen laufen als eigene Subagenten.

## 4. Phasen bis zum Release
| Phase | Inhalt | Agenten | Ergebnis |
|---|---|---|---|
| **0 Gerüst** | Next.js-Projekt, TypeScript strikt, Tailwind, Drizzle + lokale SQLite, Lint/Test-Setup, GitHub Actions CI | Koordinator | lauffähiges Grundgerüst auf `main` |
| **1 Fundament** (parallel) | Schema + Migrationen + Seed · Design-System + Layout · Sicherheitskonzept | Data Scientist, Designer, Security | Datenbank, UI-Bausteine, Auth-Spezifikation |
| **2 Funktionen** | Login/QR/Sitzungen/DAL → Seiten → Zusage → Blog → Fotos → Admin-CRUD | Web Developer (+ Data Scientist: Dashboard/Export) | Feature-komplett |
| **3 Härtung** (parallel) | Tests & Lasttests · Security-Audit · Barrierefreiheit | Stress-Tester, Security | Fehlerliste → Fixes |
| **4 Abnahme** | Prüfung gegen A1–A15, Release-Checkliste, Doku (README, Admin-Anleitung) | Kontrolle | Freigabe |
| **5 Release** | Deployment auf Vercel, Migrationen auf Turso, Smoke-Test online, Tag `v1.0.0` | Koordinator + du | Live-Website |

## 5. Definition of Done (Release v1.0)
- [ ] Alle Anforderungen A1–A15 erfüllt und von „Kontrolle“ abgenommen
- [ ] Alle Logik-Regeln 1–7 durch automatisierte Tests abgedeckt, CI grün
- [ ] Kein Zugriff auf Inhalte/Fotos/API ohne Sitzung (automatisiert geprüft)
- [ ] Lighthouse/axe: Barrierefreiheit ≥ 95, keine kritischen Verstöße
- [ ] Lasttest: 200 gleichzeitige Gäste ohne Fehler
- [ ] README + Admin-Anleitung (Codes erzeugen, Inhalte pflegen, Export, Löschen nach der Hochzeit)
- [ ] Online-Smoke-Test auf Vercel erfolgreich

## 6. Was ich von dir brauche (vor Phase 5)
1. Im Vercel-Projekt: Repo `JGrossnick/wedding_hv` verbinden (falls noch nicht geschehen) und einen **Blob-Store** anlegen und mit dem Projekt verbinden.
2. Zwei geheime Umgebungsvariablen in Vercel setzen (ich gebe dir eine Anleitung, Werte nie in den Chat): `SESSION_SECRET`, `CODE_PEPPER`.
3. Erstes Admin-Passwort legst du selbst beim ersten Start fest (Einrichtungsseite, danach gesperrt).
4. Später: Foto der Einladungskarte, Programmpunkte, echte Texte.

## 7. Risiken
| Risiko | Gegenmaßnahme |
|---|---|
| Blob-Limit erreicht → 30 Tage gesperrt | Verkleinerung, Speicheranzeige, Upload-Stopp bei 80 % |
| Code wird erraten | 2 Mio. Kombinationen, Rate-Limit, Hash-Speicherung, Codes neu erzeugbar |
| Gast verliert Code | Admin kann Code anzeigen/neu erzeugen und QR neu drucken |
| Gratis-Konditionen ändern sich | Export-Funktion (JSON/CSV), Drizzle erlaubt DB-Wechsel |

## 8. Entscheidungen (14.12.2026)
| Thema | Entscheidung |
|---|---|
| Code-Format | `WORT-12345` (5 Ziffern) |
| Admin-Login | Benutzername + persönliches Passwort je Admin |
| Löschfristen | Zusagen/Allergien/Gästeliste 3 Monate nach der Hochzeit; Fotos/Blog 12 Monate; Lösch-Funktion im Admin |
| Catering-Export | beide: mit Namen und anonym (Anzahl je Allergie/Essen) |
| Allergien für Haushaltsmitglieder | erlaubt, mit einer Einwilligung pro Haushalt (Pflicht, wenn Allergien eingetragen werden) |
| Impressum | minimales Impressum, Name/Kontakt als Platzhalter (im Admin pflegbar) |
| Erst-Einrichtung | `/admin/setup` nur solange kein Admin existiert, zusätzlich `ADMIN_SETUP_TOKEN` |
| Paarfoto | nicht im Repo; Upload im Admin, Anzeige nur nach Login |
