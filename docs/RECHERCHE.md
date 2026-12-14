# Schritt 1 – Recherche: Best Practices (Stand Dezember 2026)

## 1. Inhalt & Gästeerlebnis (Hochzeitswebsites)
- **Zusage (RSVP) ist das wichtigste Feature.** Frist und Weg zur Zusage müssen unübersehbar sein (Startseite + eigener Reiter).
- **Logistik klar beantworten:** Ort, Zeiten, Anfahrt/Parken, Unterkünfte, Essensoptionen, Regel zu Begleitpersonen und Kindern.
- **Programmpunkte getrennt einladbar** (z. B. Standesamt nur für engen Kreis) – gute Plattformen erlauben Einladung pro Event.
- **Mobile first:** Die meisten Gäste öffnen die Seite über das Handy bzw. den QR-Code der Einladung.
- **Keine doppelte Datenpflege:** Zusagen fließen direkt in Übersicht/Export (Caterer, Sitzplan).
- **Foto-Sharing per QR-Code ohne App** ist ein etablierter Trend.
- Typische Reiter: Home (Namen, Datum, Countdown), Unsere Geschichte/Blog, Ablauf, Location/Anfahrt, Fotos, Zusage.

## 2. Design
- Hell, viel Weißraum, eine Akzentfarbe aus der Einladungskarte, Kombination aus Serifen-Schrift für Überschriften und gut lesbarer serifenloser Schrift für Text.
- Farben/Schriften als **Design-Tokens (CSS-Variablen)**, damit sie später an die Einladungskarte angepasst werden können, ohne Komponenten umzubauen.

## 3. Barrierefreiheit (ältere / beeinträchtigte Gäste)
- Ziel **WCAG 2.2 AA**: Kontrast ≥ 4.5:1, Grundschrift ≥ 18 px, Klickflächen ≥ 44×44 px, sichtbarer Fokus, Bedienung per Tastatur und Screenreader.
- Login mit **einem einzigen Feld**, Code ohne Groß-/Kleinschreibung, ohne verwechselbare Zeichen (0/O, 1/l/I), Bindestrich optional; alternativ **QR-Code scannen = eingeloggt**.
- Gerät bleibt angemeldet (lange Sitzung), damit niemand den Code erneut eingeben muss.

## 4. Technik (verifizierte Versionen, npm 14.12.2026)
| Baustein | Wahl | Version |
|---|---|---|
| Framework | Next.js (App Router, Server Actions) | 16.5 |
| UI | React / Tailwind CSS | 19.3 / 4.3 |
| Datenbank | Turso (libSQL/SQLite) über Vercel Marketplace | @libsql/client 0.18 |
| ORM / Migrationen | Drizzle ORM / drizzle-kit | 0.45 |
| Sitzungen | jose bzw. eigene DB-Sitzungen | 6.3 |
| Validierung | zod | 4.6 |
| Fotos | Vercel Blob + sharp (Verkleinerung) | 2.9 / 0.35 |
| QR-Codes | qrcode | 1.5 |
| Tests | Vitest, Playwright | 5.1 / 1.66 |

Erkenntnisse:
- **Next.js 16:** `middleware.ts` heißt jetzt `proxy.ts` (Node-Runtime). Der Proxy soll nur *optimistisch* prüfen (Cookie vorhanden?) – keine DB-Abfragen. Die echte Prüfung passiert in einer **Data Access Layer (DAL)** vor jedem Lesen/Schreiben. Request-APIs (`cookies()`) sind async.
- Sitzungs-Cookie: `httpOnly`, `secure`, `sameSite=lax`, serverseitig gesetzt.
- **Turso-Integration in Vercel** stellt automatisch `TURSO_DATABASE_URL` und `TURSO_AUTH_TOKEN` bereit → Migrationen können beim Build laufen, ohne dass Zugangsdaten im Code/Chat landen. Lokal: normale SQLite-Datei.
- **SQLite direkt auf Vercel ist nicht möglich** (flüchtiges Dateisystem) → Turso ist die richtige Wahl.

## 5. Kosten / Gratis-Grenzen
- **Vercel Hobby:** kostenlos, nur für private, nicht-kommerzielle Nutzung (passt). Seit Sept. 2026 max. 10 GB Deployment-Speicher; alte Deployments werden sonst gelöscht (unkritisch).
- **Vercel Blob (Hobby):** kostenlos innerhalb der Limits, keine Überziehungskosten – **aber bei Überschreitung ist Blob 30 Tage gesperrt.** Nutzerberichte nennen ca. 1 GB Speicher, 10 GB Transfer, 10.000 einfache / 2.000 erweiterte Operationen pro Monat (nicht offiziell bestätigt).
  → Konsequenz: Fotos beim Upload stark verkleinern (~1600 px, WebP, ~200–400 KB), Vorschaubilder erzeugen, Speicherstand im Admin-Dashboard anzeigen, Upload-Sperre vor Erreichen der Grenze. Originale in geteiltem Ordner (z. B. Google Drive) sammeln.
- **Turso Free:** Grenzen laut Drittanbietern ca. 5 GB Speicher, 500 Mio. gelesene / 10 Mio. geschriebene Zeilen pro Monat – für eine Hochzeit weit ausreichend (offizielle Zahlen vor Release prüfen).

## 6. Sicherheit
- Kurze, leicht tippbare Codes sind wenig zufällig → **Rate-Limiting** (pro IP und global) ist Pflicht, Codes werden nur als **HMAC-Hash** gespeichert.
- Fotos/Inhalte nur über geprüfte Server-Routen ausliefern; Seite per `noindex` + `X-Robots-Tag` aus Suchmaschinen halten.
- Sicherheits-Header (CSP, HSTS, X-Frame-Options), Markdown nur bereinigt rendern (XSS).

## 7. Datenschutz / Recht (keine Rechtsberatung)
- Die Seite speichert personenbezogene Daten (Namen, Zusagen, **Allergien = ggf. Gesundheitsdaten**) → Datenschutzerklärung nötig, von jeder Seite (auch Login) mit einem Klick erreichbar.
- Ob ein Impressum für eine rein private, passwortgeschützte Seite nötig ist, ist umstritten → vorsorglich minimale Impressumsseite mit Platzhaltern; im Zweifel rechtlich prüfen lassen.
- Datensparsamkeit: keine Tracker, keine Analytics, keine externen Schriften zur Laufzeit (Fonts selbst gehostet), Lösch-Funktion nach der Hochzeit.

## Quellen
- [Joy – Wedding Website Checklist](https://withjoy.com/blog/what-to-put-on-your-wedding-website-the-complete-checklist/)
- [The Yes Girls – Designing a website for your wedding (2026)](https://theyesgirls.com/designing-a-website-for-your-wedding/)
- [Sayi.do – 10 Essential Wedding Website Features](https://sayi.do/articles/10-essential-wedding-website-features)
- [Pearl – What to include on your wedding website](https://pearl.davidsbridal.com/inspiration/advice/what-to-include-on-your-wedding-website-in-2025/)
- [Programming Insider – What makes a good wedding website builder](https://programminginsider.com/what-makes-a-good-wedding-website-builder-features-couples-should-actually-look-for/)
- [GuestCam – Best wedding websites 2026](https://guestcam.co/blog/best-wedding-websites-and-registries)
- [Vercel – Hobby Plan](https://vercel.com/docs/plans/hobby)
- [Vercel – Blob usage and pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing)
- [Vercel Community – Hobby Blob quotas](https://community.vercel.com/t/hobby-blob-quotas-rolling-30-days-or-fixed-reset-and-where-to-find-the-reset-time/1000000392)
- [The New Stack – Vercel Hobby deployment retention](https://thenewstack.io/vercel-hobby-deployment-retention/)
- [Vercel Marketplace – Turso Cloud](https://vercel.com/marketplace/tursocloud)
- [Turso – Vercel integration docs](https://docs.turso.tech/integrations/vercel.md)
- [CostBench – Turso Free Plan 2026](https://costbench.com/software/database-as-service/turso/free-plan)
- [Auth0 – Next.js 16 auth with server actions & proxy](https://auth0.com/blog/handling-auth-nextjs16-with-server-actions-middleware/)
- [Vercel – Application authentication on Vercel](https://vercel.com/kb/guide/application-authentication-on-vercel)
- [Clerk – Next.js authentication guide 2026](https://clerk.com/articles/nextjs-authentication-guide-2026)
- [GIGA – DSGVO für private Webseiten](https://www.giga.de/ratgeber/tipps/dsgvo-fuer-private-webseiten-checkliste-und-tipps/)
- [IHK München – Datenschutzerklärung](https://www.ihk-muenchen.de/ratgeber/recht/datenschutz/eu-datenschutz-grundverordnung/datenschutzerklaerung/)
