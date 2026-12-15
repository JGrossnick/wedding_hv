# Entwurf: Datenschutzerklärung, Impressum und Datenschutz-Funktionen

> **Wichtig – keine Rechtsberatung.** Dies ist ein technisch informierter Entwurf, passend zur
> geplanten Funktionsweise der Website. Er ersetzt keine rechtliche Prüfung. Stellen mit
> **[BITTE PRÜFEN]** müssen vor dem Livegang mit den aktuellen Angaben der Anbieter abgeglichen
> werden; `[PLATZHALTER]` sind auszufüllen. Der fertige Text wird im Admin unter „Inhalte →
> Datenschutz“ gepflegt (nicht im Code, CLAUDE.md Regel 6).
>
> **Stand Phase 3 (Audit):** Der Seed-Text der Seite `datenschutz` (`scripts/seed.ts`) ist eine an die
> tatsächliche Verarbeitung angepasste Kurzfassung dieses Entwurfs mit `[Platzhaltern]`. Der Seed
> überschreibt bestehende Seiten **nicht** – in einer schon befüllten Datenbank den Text im Admin unter
> „Inhalte“ ersetzen. Abgleich Entwurf ↔ Umsetzung: Teil D.

---

## Teil A – Entwurf der Datenschutzerklärung (für die Seite `/datenschutz`)

### Datenschutzerklärung

Diese Website ist die private Einladungs- und Informationsseite zu unserer Hochzeit. Sie ist nur
für eingeladene Gäste gedacht und nur mit einem persönlichen Zugangscode erreichbar. Wir verarbeiten
so wenige Daten wie möglich und nur für die Planung unserer Feier.

#### 1. Wer ist verantwortlich?
[PLATZHALTER: Vorname Nachname und Vorname Nachname]
[PLATZHALTER: Straße Hausnummer, PLZ Ort]
E-Mail: [PLATZHALTER: E-Mail-Adresse] · Telefon (optional): [PLATZHALTER]

Wir sind Privatpersonen. Einen Datenschutzbeauftragten haben wir nicht (keine Pflicht).
**[BITTE PRÜFEN]**: Ob die DSGVO für eine rein private Feier überhaupt gilt
(„Haushaltsausnahme“, Art. 2 Abs. 2 lit. c DSGVO), ist bei einer Website mit Gästedaten und
Dienstleistern nicht eindeutig. Wir halten uns vorsorglich an die DSGVO.

#### 2. Welche Daten wir verarbeiten und wozu

| Daten | Zweck | Rechtsgrundlage |
|---|---|---|
| Name(n) der Personen eines Haushalts, Kind ja/nein, Begleitung | Einladung, Sitzplan, Planung | Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Organisation der Feier) bzw. lit. b (Teilnahme an der Feier auf Einladung) **[BITTE PRÜFEN]** |
| Zu- oder Absage je Programmpunkt, Essenswunsch, Nachricht an uns | Planung mit Location und Catering | Art. 6 Abs. 1 lit. f DSGVO |
| **Allergien und Unverträglichkeiten** | Damit niemand etwas Unverträgliches isst; Weitergabe an das Catering | **Ausdrückliche Einwilligung**, Art. 9 Abs. 2 lit. a i. V. m. Art. 6 Abs. 1 lit. a DSGVO – solche Angaben können Gesundheitsdaten sein |
| Blogbeiträge und Fotos, die du selbst einstellst (nur mit Freigabe durch uns) | Erinnerungen mit den Gästen teilen | Art. 6 Abs. 1 lit. a DSGVO (deine Einwilligung durch das Hochladen) bzw. lit. f |
| Zugangscode (nur als nicht umkehrbarer Hash gespeichert), Anmelde-Sitzung (zufällige Kennung als Hash, Anmelde-/letzter Nutzungszeitpunkt, gekürzte Browserkennung/User-Agent) | Nur Eingeladene sehen die Seite | Art. 6 Abs. 1 lit. f DSGVO |
| Gekürzter, verschlüsselter Wert (Hash) deiner IP-Adresse bei **fehlgeschlagenen** Anmeldungen, max. 24 Stunden | Schutz vor dem Erraten von Codes | Art. 6 Abs. 1 lit. f DSGVO |
| Technische Zugriffsdaten beim Hoster (IP-Adresse, Zeitpunkt, aufgerufene Seite, Browser) | Betrieb und Sicherheit der Website | Art. 6 Abs. 1 lit. f DSGVO |

Fotos können Personen zeigen. Bitte lade nur Fotos hoch, mit deren Veröffentlichung im Gästekreis
die gezeigten Personen einverstanden sind. Beim Hochladen entfernen wir automatisch versteckte
Bildinformationen wie Aufnahmeort (GPS) und Kameradaten.

Die Angabe von Allergien ist freiwillig. Du kannst deine Einwilligung jederzeit widerrufen, indem du
die Angabe löschst oder uns schreibst. Der Widerruf gilt für die Zukunft. Ohne Angabe können wir
Unverträglichkeiten beim Essen leider nicht berücksichtigen.

#### 3. Cookies und Tracking
Wir setzen genau **ein technisch notwendiges Cookie** (`__Host-hv_session`). Es enthält eine
zufällige Kennung, damit du angemeldet bleibst (Gäste bis zu 180 Tage, bei Nutzung verlängert, höchstens
400 Tage; Verwaltung bis zu 14 Tage, höchstens 30).
Es wird gelöscht, wenn du dich abmeldest. Dafür ist keine Einwilligung nötig (§ 25 Abs. 2 Nr. 2 TDDDG).

Wir verwenden **keine** Analyse- oder Werbedienste, keine Tracking-Pixel, keine Social-Media-Plugins,
keine eingebetteten Karten und laden keine Schriften oder Skripte von fremden Servern.

#### 4. Wer die Daten erhält
- **Wir (das Brautpaar) sowie Trauzeuge und Trauzeugin** als Mitorganisatoren mit Verwaltungszugang.
- **Andere Gäste** sehen nur freigegebene Blogbeiträge und Fotos (mit Vornamen der Verfasser:innen)
  sowie allgemeine Informationen – **keine** Zusagen, Essenswünsche oder Allergien anderer.
- **Location und Catering** erhalten von uns nur, was sie brauchen (Anzahl, Essenswünsche, Allergien
  ohne Namen, soweit möglich – sonst mit Namen, wenn für die Zuordnung am Platz nötig).
- **Technische Dienstleister** (Auftragsverarbeiter, Art. 28 DSGVO):
  - **Vercel Inc.** (Hosting der Website und Speicherung der Fotos, „Vercel Blob“).
    Sitz USA; Serverregion **[BITTE PRÜFEN: in den Projekteinstellungen gewählte Region, z. B. Frankfurt
    `fra1`]**. Datenschutz-Informationen und Auftragsverarbeitungsvertrag (DPA) **[BITTE PRÜFEN]**.
  - **Turso / ChiselStrike Inc.** (Datenbank). Sitz **[BITTE PRÜFEN]**, Datenbank-Region **[BITTE PRÜFEN:
    möglichst EU]**, DPA **[BITTE PRÜFEN]**.
- **Übermittlung in Drittländer:** Bei US-Anbietern kann eine Übermittlung in die USA nicht
  ausgeschlossen werden (z. B. Support, Betrieb). Grundlage: **[BITTE PRÜFEN: Zertifizierung des Anbieters
  nach dem EU-US Data Privacy Framework und/oder Standardvertragsklauseln]**.

Wir verkaufen keine Daten und geben sie nicht für Werbung weiter.

#### 5. Wie lange wir Daten speichern
- Zusagen, Essenswünsche, **Allergien**, Nachrichten und Gästeliste: bis zur Hochzeit und danach
  höchstens **[PLATZHALTER: 3] Monate** (für Rückfragen und Dankeskarten), dann gelöscht.
- Fotos und Blogbeiträge: bis **[PLATZHALTER: 12 Monate]** nach der Hochzeit, damit alle Gäste sie
  herunterladen können; danach wird die Website abgeschaltet und alles gelöscht.
- Anmelde-Sitzungen: bis Abmeldung bzw. Ablauf (max. 180 Tage ohne Nutzung, absolut 400 Tage);
  Fehlversuche bei der Anmeldung: 24 Stunden.
- Server-Logdateien des Hosters: **[BITTE PRÜFEN: Aufbewahrungsdauer bei Vercel]**.
- Datensicherungen beim Datenbankanbieter: **[BITTE PRÜFEN: Dauer der Backups/Point-in-Time-Restore]**.

#### 6. Deine Rechte
Du hast das Recht auf **Auskunft** (Art. 15), **Berichtigung** (Art. 16), **Löschung** (Art. 17),
**Einschränkung** (Art. 18), **Datenübertragbarkeit** (Art. 20), **Widerspruch** gegen Verarbeitungen
auf Grundlage berechtigter Interessen (Art. 21) und auf **Widerruf** erteilter Einwilligungen
(Art. 7 Abs. 3). Vieles kannst du direkt auf der Website erledigen: Angaben ändern oder löschen,
deine Daten herunterladen, eigene Fotos löschen. Sonst genügt eine kurze Nachricht an uns.

Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, z. B. in deinem Bundesland
oder bei der für uns zuständigen: **[PLATZHALTER: Landesbeauftragte/r für Datenschutz, Bundesland]**.

#### 7. Sicherheit
Die Verbindung ist verschlüsselt (HTTPS). Zugangscodes und Passwörter speichern wir nur in nicht
umkehrbarer Form. Fotos sind nicht öffentlich abrufbar, sondern nur nach Anmeldung. Die Seite ist für
Suchmaschinen gesperrt.

Stand: [PLATZHALTER: Datum]

---

## Teil B – Empfehlung zum Impressum (`/impressum`)

- Ob eine **private, passwortgeschützte** Hochzeitsseite ein Impressum braucht (§ 5 DDG, § 18 MStV),
  ist umstritten: Die Impressumspflicht trifft vor allem geschäftsmäßige Angebote; für rein private
  Seiten im Familien- und Freundeskreis wird sie meist verneint. Die Login-Seite ist aber öffentlich
  erreichbar. **[BITTE PRÜFEN]**
- **Empfehlung:** vorsorglich eine minimale Anbieterkennzeichnung, von jeder Seite (auch Login) mit
  einem Klick erreichbar:
  ```
  Impressum
  Diese Website ist ein privates, nicht kommerzielles Angebot.
  Verantwortlich: [Vorname Nachname], [Straße Hausnummer], [PLZ Ort]
  Kontakt: [E-Mail-Adresse]
  ```
- Statt Wohnanschrift keine Postfach-Adresse (nicht ausreichend). Wer die eigene Adresse nicht
  öffentlich zeigen möchte, kann eine ladungsfähige Anschrift eines Impressums-Services nutzen
  **[BITTE PRÜFEN]**. Die Seite ist `noindex`, die Adresse taucht also nicht in Suchmaschinen auf.

---

## Teil C – Datenschutz-Funktionen, die die App bieten MUSS

| # | Funktion | Umsetzung (Phase 2) |
|---|---|---|
| D1 | **Einwilligung für Allergien** | Auf `/zusage`: Allergie-Feld erst nach Ankreuzen der Checkbox „Ich willige ein, dass meine Angaben zu Allergien/Unverträglichkeiten zur Essensplanung gespeichert und an das Catering weitergegeben werden. Widerruf jederzeit möglich (Link Datenschutz).“ Nicht vorausgewählt. Server Action speichert Allergien **nur**, wenn `consent === true` (zod), sonst leer. Speichern: `allergy_consent_at` (Zeitpunkt) pro Person. Widerruf (Checkbox ab) ⇒ Allergietext sofort löschen. Gilt pro Person; Eingabe für Mitglieder desselben Haushalts ist zulässig (Hinweis: „Bitte nur mit deren Einverständnis“). |
| D2 | **Löschfunktion nach der Hochzeit** | `/admin/einstellungen` → „Daten löschen“ in zwei Stufen: (a) *Planungsdaten*: Zusagen, Essenswünsche, Allergien, Nachrichten, Gästenamen anonymisieren/löschen, alle Gast-Sitzungen beenden; (b) *Alles*: zusätzlich Fotos (DB **und** Blob-Dateien), Blog, Haushalte, Login-Versuche, Audit-Log. Bestätigung durch Eintippen eines Wortes, vorher Hinweis auf Export. Im Dashboard ab Hochzeitsdatum + Frist (Einstellung `delete_after_days`, Standard 90) deutlicher Erinnerungsbanner. Keine automatische Löschung ohne Bestätigung (Fehlbedienung), aber Erinnerung. |
| D3 | **Auskunft/Export pro Haushalt** | Gast: Button „Meine Daten herunterladen“ (JSON, nur eigener Haushalt: Personen, Zusagen, Essenswünsche, Allergien, Nachrichten, eigene Posts/Foto-Liste). Admin: derselbe Export für einen gewählten Haushalt (für Anfragen per E-Mail). Route Handler mit DAL + `Content-Disposition: attachment`, `Cache-Control: no-store`. |
| D4 | **Fotos/Beiträge durch Uploader löschen** | Uploader sieht „Löschen“ an eigenen Fotos/Beiträgen; Server Action prüft Besitz; löscht DB-Zeile **und** Blob-Dateien (Vollbild + Vorschaubild). Admin kann alles löschen. |
| D5 | **Berichtigung** | Gast kann Namen-Schreibweise nicht selbst ändern (Einladungsdaten), aber Admin; Hinweis „Name falsch geschrieben? Schreib uns.“ Zusagedaten ändert der Gast selbst bis zur Frist, danach per Nachricht an Admin. |
| D6 | **Datenschutz-Link überall** | Footer auf allen Seiten inkl. `/login` und `/l`: „Datenschutz“, „Impressum“. |
| D7 | **Hinweis beim Upload** | Kurzer Text am Upload: „Lade nur Fotos hoch, mit denen die gezeigten Personen einverstanden sind. Ortsdaten werden automatisch entfernt.“ |
| D8 | **Catering-Export ohne Namen** | CSV-Export Essen/Allergien wahlweise **ohne Namen** (nur Tisch/Anzahl) – Datensparsamkeit bei Weitergabe. Export-Aktion ins Audit-Log. |
| D9 | **Datensparsamkeit** | Keine Geburtsdaten, Adressen, Telefonnummern, E-Mails im Gästeprofil (nicht nötig – Einladung ist gedruckt). Keine IP-Speicherung außer gehasht für Fehlversuche (24 h). |
| D10 | **Abmelden** | Gut sichtbarer „Abmelden“-Knopf (wichtig für geteilte Geräte). |

Offene Punkte für das Brautpaar: Speicherdauern (Teil A §5), Regionen/DPAs der Anbieter, ob Allergien
mit Namen an das Catering gehen, Impressum ja/nein, ob Gäste Allergien für andere Haushaltsmitglieder
eintragen dürfen.

---

## Teil D – Abgleich Entwurf ↔ Umsetzung (Audit Phase 3, 14.12.2026)

| # | Ist-Stand | Bewertung |
|---|---|---|
| D1 | Einwilligungs-Checkbox auf `/zusage`, nicht vorausgewählt. Server lehnt Allergie-Angaben ohne Einwilligung ab (`src/lib/rsvp/rules.ts`, Unit- und E2E-Test). Gespeichert wird `household_responses.allergy_consent_at` – **eine Einwilligung pro Haushalt**, nicht pro Person. Widerruf = Allergie-Felder leeren und speichern. | erfüllt (Abweichung: pro Haushalt, Hinweis im Formular „nur mit Einverständnis“) |
| D2 | `/admin/einstellungen/datenschutz`: zwei Stufen – (a) Planungsdaten (Haushalte, Personen, Zusagen, Allergien, Nachrichten, Gast-Sitzungen), (b) Fotos **inkl. Blob-Dateien** und Blog. Doppelte Bestätigung (Häkchen „Sicherung“ + Wort „LÖSCHEN“, serverseitig geprüft). Fristen 3/12 Monate nach Hochzeitsdatum werden im Dashboard angezeigt; nie automatisch. Nicht gelöscht: Admin-Konten, Seiten, Programm, Einstellungen, `audit_log` (nur IDs/Ereignisse, keine Inhalte), `login_attempts` (verfallen nach 24 h von selbst). | erfüllt; nach Stufe (b) Projekt/Datenbank/Blob-Store bei den Anbietern löschen (Release-Checkliste SECURITY.md) |
| D3 | Admin: `GET /api/admin/export/haushalt/<id>` (vollständig, inkl. interner Notiz). **Neu (Phase 3):** Gast-Selbstauskunft `GET /api/meine-daten` (Link auf `/zusage`), nur eigener Haushalt aus der Sitzung, ohne interne Notiz, `no-store`, Audit `export.self`. | erfüllt |
| D4 | Gäste löschen eigene Fotos (DB + beide Dateien) und eigene Beiträge; Admin alles. Besitzprüfung serverseitig (E2E: fremde IDs abgewiesen). | erfüllt |
| D5 | Namen ändert der Admin; selbst angelegte Begleitpersonen/Kinder ändert der Haushalt. Nach der Frist nur noch lesen + Kontakt-E-Mail. | erfüllt |
| D6 | `SiteFooter` mit Datenschutz/Impressum auf allen Seiten inkl. `/login`, `/l`, `/admin/login`. Beide Seiten öffentlich ohne Sitzung. | erfüllt |
| D7 | Hinweis auf `/fotos/hochladen`: nur Fotos mit Einverständnis der Gezeigten; GPS/Kameradaten werden entfernt. | **fehlte – in Phase 3 ergänzt** |
| D8 | Catering-Export anonym (ohne Namen) und mit Namen; jeder Export im Audit-Log; CSV gegen Formel-Injektion gesichert. | erfüllt |
| D9 | Keine Adressen/Telefon/E-Mail/Geburtsdaten der Gäste. IP nur als HMAC bei Fehlversuchen (24 h). **Zusätzlich gespeichert:** gekürzter User-Agent pro Sitzung (in Teil A und im Seed-Text ergänzt). | erfüllt |
| D10 | „Abmelden“ im Kopf (mobil im Menü), POST + Löschen der Sitzung. | erfüllt |

Weiterhin offen (Entscheidung des Brautpaars / rechtliche Prüfung): Verantwortliche und Anschrift,
Regionen und AV-Verträge (DPA) bei Vercel und Turso, Drittland-Grundlage, Aufbewahrung von Hoster-Logs
und Datenbank-Backups (Point-in-Time-Restore hält gelöschte Daten ggf. noch Tage vor), zuständige
Aufsichtsbehörde, Impressum ja/nein.

