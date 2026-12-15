# Release-Checkliste v1.0

Zusammengeführt aus `docs/SECURITY.md` §17, `docs/PLAN.md` (§4 Phase 5, §5 Definition of Done, §6) und
der Abnahme (`docs/ABNAHME.md`). Hake jeden Punkt ab, bevor die Einladungen rausgehen.
Werte von Secrets gehören nie in Dateien, Chats oder Tickets.

## A. Vor dem ersten Deployment (im Repository)

- [ ] Ordner **`src/app/designsystem/`** löschen (Vorschau mit Demo-Inhalten; nur in `next dev`
      erreichbar, soll aber nicht ausgeliefert werden). Danach `src/lib/designsystem.ts` und die
      Proxy-Ausnahme prüfen, `npm run check`, `npm run build` und `npm run test:e2e` grün.
- [ ] `npm run check`, `npm run build`, `npm run test:e2e` auf `main` grün (CI).
- [ ] `npm audit --omit=dev` und Next.js-Patch-Stand prüfen (bekannt: F7, transitive `zod` über
      `@vercel/blob` – niedrig, siehe SECURITY.md §16).
- [ ] Keine Secrets im Repo (`git grep` nach Tokens; `.env.local` ist nicht eingecheckt).

## B. Vercel-Projekt

- [ ] Repository `JGrossnick/wedding_hv` verbunden; Build-/Install-Befehl aus `vercel.json`.
- [ ] **Function-Region EU** (z. B. `fra1`, Frankfurt).
- [ ] **Blob-Store** angelegt, Zugriff **privat**, Region EU, mit dem Projekt verbunden
      (`BLOB_STORE_ID` wird automatisch gesetzt). Ohne Verbindung schlagen Uploads bewusst fehl.
- [ ] **Deployment Protection** für **Preview**-Deployments eingeschaltet (Vercel Authentication,
      „Standard Protection“). Wichtig, weil Previews dieselbe Datenbank mit echten Gästedaten nutzen.
      Production bleibt ohne Vercel-Schutz (Gäste melden sich per Code an).
- [ ] Keine Vercel Web Analytics, Speed Insights oder Log Drains aktivieren (kein Tracking).
- [ ] Hobby-Plan: Limits (Funktionen, Bandbreite, Blob 1 GB) im Dashboard ansehen (A14).

## C. Datenbank & Secrets (Vercel → Settings → Environment Variables)

Entscheidung: **Production und Preview nutzen dieselbe Turso-Datenbank.**

- [ ] **Turso-Datenbank** in einer EU-Region angelegt; `TURSO_DATABASE_URL` und `TURSO_AUTH_TOKEN`
      für Production **und** Preview gesetzt.
- [ ] **`CODE_PEPPER`** (≥ 32 Zeichen, `openssl rand -base64 32`) gesetzt und **in Production und Preview
      identisch** – beide lesen dieselben Code-Hashes. Unterschiedliche Werte ⇒ Gast-Codes funktionieren in
      einer der beiden Umgebungen nicht, und Druck-Codes lassen sich dort nicht entschlüsseln.
      **Nach dem Drucken der Codes nie mehr ändern.**
- [ ] **`SESSION_SECRET`** (≥ 32 Zeichen) gesetzt (darf je Umgebung verschieden sein; dann zählen die
      Pro-IP-Fehlversuche getrennt, die globale Bremse bleibt gemeinsam).
- [ ] Keine Beispielwerte aus `.env.example` (die App bricht auf Production sonst bewusst ab).
- [ ] **`SEED_ALLOW` nirgends setzen** und den Seed nie gegen die Turso-DB laufen lassen (würde
      Demo-Haushalte in die echte Datenbank schreiben).
- [ ] `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` **nicht** setzen; keine Secrets mit `NEXT_PUBLIC_`-Präfix.
- [ ] **Migrationen:** laufen bei jedem Build automatisch – wegen der gemeinsamen DB **auch bei
      Preview-Builds**. Branches mit Schemaänderung nur rückwärtsverträglich bauen und vorher eine
      Sicherung ziehen (Turso-Backup oder Admin → Export → Komplette Sicherung).
- [ ] **AV-Verträge (DPA)** mit Vercel und Turso abgeschlossen bzw. akzeptiert; Regionen (Vercel
      Functions, Blob, Turso) notiert für die Datenschutzerklärung.

## D. Erst-Einrichtung

- [ ] `ADMIN_SETUP_TOKEN` (≥ 32 Zeichen) setzen, deployen, unter `/admin/setup` den ersten Admin anlegen
      (Anleitung: `docs/ADMIN-ANLEITUNG.md` §1).
- [ ] **`ADMIN_SETUP_TOKEN` danach in Vercel löschen** und neu deployen. Prüfen: `/admin/setup` zeigt
      „nicht gefunden“.
- [ ] Weitere Admins (Trauzeugin, Trauzeuge) anlegen; jede Person ändert ihr Startpasswort.

## E. Domain, Inhalte und Codes

- [ ] Eigene Domain verbunden. HSTS enthält `includeSubDomains`: nur ok, wenn **alle** Subdomains HTTPS
      können – sonst eigene Subdomain (z. B. `hochzeit.example.de`) verwenden oder den Header anpassen.
- [ ] **`public_url`** unter Admin → Einstellungen auf `https://<domain>` gesetzt, **bevor** QR-Codes
      gedruckt werden. Testdruck: QR-Code führt auf `https://<domain>/l#…` und meldet an.
- [ ] Einstellungen geprüft: Namen, Datum/Uhrzeit, Ort, **Zusage-Frist**, Kontakt-E-Mail.
- [ ] **Datenschutzerklärung und Impressum** unter Admin → Inhalte vollständig ausgefüllt – keine
      `[Platzhalter]` mehr; Regionen und Auftragsverarbeiter eingetragen (der Seed überschreibt bestehende
      Seiten nicht).
- [ ] Startseite und Location-Text gefüllt, Paarfoto hochgeladen und gesetzt.
- [ ] Programmpunkte angelegt; Haushalte mit mindestens einer Person und den richtigen Einladungen.

## F. Nach dem Deployment prüfen (Production)

- [ ] **Header:** `curl -sI https://<domain>/login` zeigt `Content-Security-Policy`,
      `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
      `Referrer-Policy`, `X-Robots-Tag: noindex…`, kein `X-Powered-By`.
- [ ] **Rate-Limit / `x-real-ip`:** 11 falsche Codes von einer Leitung → freundliche Sperre; von einer
      anderen Leitung (z. B. Handy im Mobilfunk) gleichzeitig weiterhin möglich. (Bestätigt, dass Vercel
      die Client-IP setzt; SECURITY.md F8.)
- [ ] **Vercel-Logs** nach Testlogins stichprobenartig: keine Codes, Namen, Allergien, IPs im Klartext –
      nur `login_failed { kind }` u. Ä.
- [ ] Ohne Anmeldung: `/`, `/blog`, `/fotos`, `/zusage`, `/admin` leiten auf die Anmeldung um;
      `/api/fotos/1` liefert 401; `/datenschutz` und `/impressum` sind lesbar.
- [ ] Preview-Adresse ohne Vercel-Login → Vercel-Anmeldeseite (Deployment Protection greift).

## G. Online-Smoke-Test (Production)

- [ ] Gast-Login mit Code (klein, ohne Bindestrich) und per **QR-Code** vom Handy.
- [ ] Zusage abgeben, ändern, mit Allergie + Einwilligung; zweites Gerät desselben Haushalts →
      Konflikthinweis; Testdaten danach wieder entfernen (Haushalt löschen).
- [ ] Gast mit Upload-Recht lädt ein Foto hoch (auch vom iPhone) → Admin gibt frei → Foto in der Galerie;
      Bild öffnet nur angemeldet.
- [ ] Gast mit Blog-Recht schreibt Beitrag → „Beitrag bearbeiten“ auf der Detailseite funktioniert.
- [ ] Admin: Dashboard, alle vier Exporte herunterladen (CSV öffnet in Excel/Numbers), Druckbogen.
- [ ] Logout von Gast und Admin.
- [ ] Optional (PLAN §5): Lighthouse Barrierefreiheit ≥ 95 auf Login, Startseite, Zusage; kurzer
      Screenreader-Durchgang (VoiceOver/NVDA).
- [ ] Optional: kurzer Lasttest gegen eine **geschützte Preview** – Achtung, gemeinsame DB: nur lesende
      Szenarien oder vorher Sicherung.

## H. Release

- [ ] Alles oben abgehakt; `docs/ABNAHME.md` aktuell.
- [ ] Tag **`v1.0.0`** auf dem freigegebenen Commit setzen und pushen (`git tag -a v1.0.0 -m "Release 1.0"`
      und `git push origin v1.0.0`).
- [ ] Codes drucken und Einladungen verschicken.

## I. Nach der Hochzeit (Betrieb)

- [ ] 3 Monate danach: Planungsdaten löschen; 12 Monate danach: Fotos & Blog löschen (jeweils vorher
      Sicherung; Admin-Anleitung §13). Danach „Alle Gäste abmelden“.
- [ ] Zum Schluss Vercel-Projekt, Blob-Store und Turso-Datenbank inkl. Backups/Point-in-Time löschen.
