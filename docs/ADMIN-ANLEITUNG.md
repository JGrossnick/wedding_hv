# Admin-Anleitung

Diese Anleitung ist für dich, wenn du die Hochzeitswebsite verwaltest (Brautpaar, Trauzeugin,
Trauzeuge). Du brauchst keine Programmierkenntnisse. Den Admin-Bereich erreichst du unter
`https://<eure-domain>/admin`.

> **Kurz vorweg:** Alles, was Gäste sehen (Namen, Datum, Texte, Ort), kannst du im Admin ändern.
> Gast-Codes sind wie Haustürschlüssel – gib sie nur an die jeweiligen Gäste weiter.

## Inhalt
1. [Erstes Admin-Konto einrichten](#1-erstes-admin-konto-einrichten)
2. [Weitere Admins anlegen und Passwort ändern](#2-weitere-admins-anlegen-und-passwort-ändern)
3. [Grundeinstellungen](#3-grundeinstellungen)
4. [Programmpunkte](#4-programmpunkte)
5. [Haushalte und Gäste anlegen](#5-haushalte-und-gäste-anlegen)
6. [Rechte an Gäste vergeben (Blog, Fotos)](#6-rechte-an-gäste-vergeben-blog-fotos)
7. [Codes und QR-Codes drucken](#7-codes-und-qr-codes-drucken)
8. [Inhalte, Datenschutz und Impressum](#8-inhalte-datenschutz-und-impressum)
9. [Blog](#9-blog)
10. [Fotos](#10-fotos)
11. [Zusagen verfolgen und Catering-Export](#11-zusagen-verfolgen-und-catering-export)
12. [Wenn etwas schiefgeht](#12-wenn-etwas-schiefgeht)
13. [Nach der Hochzeit: Löschfristen](#13-nach-der-hochzeit-löschfristen)

---

## 1. Erstes Admin-Konto einrichten

Das geht genau **einmal**, solange es noch keinen Admin gibt.

1. In Vercel muss die Umgebungsvariable `ADMIN_SETUP_TOKEN` gesetzt sein (ein langer Zufallswert,
   mindestens 32 Zeichen, z. B. aus `openssl rand -base64 32`). Nach dem Setzen einmal neu deployen.
2. Öffne `https://<eure-domain>/admin/setup`.
3. Trage ein:
   - **Einrichtungs-Code** – der Wert aus `ADMIN_SETUP_TOKEN`,
   - **Dein Name** – damit meldest du dich später an (z. B. „Viviane“),
   - **Passwort** zweimal – mindestens 12 Zeichen, gern ein ganzer Satz.
4. Klicke **Konto anlegen**. Du landest im Admin-Bereich.
5. **Ganz wichtig danach:** In Vercel unter *Settings → Environment Variables* die Variable
   `ADMIN_SETUP_TOKEN` **löschen** und neu deployen. Die Einrichtungsseite ist ab jetzt ohnehin gesperrt,
   aber ein ungenutzter Schlüssel soll nicht herumliegen.

Später meldest du dich unter `/admin/login` mit Name und Passwort an (Passwort-Manager funktionieren).
Nach 5 falschen Versuchen ist die Anmeldung für ca. 15 Minuten gesperrt.

## 2. Weitere Admins anlegen und Passwort ändern

**Admin → Einstellungen → Admins**

- **Neuer Admin:** Name (z. B. „Trauzeugin Kim“) und ein Startpasswort eintragen. Gib das Startpasswort
  persönlich weiter; die Person ändert es nach der ersten Anmeldung selbst.
- **Eigenes Passwort ändern:** aktuelles Passwort + neues Passwort zweimal. Alle deine anderen Geräte
  werden dabei abgemeldet. Auch hier gilt: nach 5 falschen „aktuellen Passwörtern“ kurze Sperre.
- **Admin deaktivieren:** beendet sofort alle Sitzungen dieser Person. Dich selbst und den letzten
  aktiven Admin kannst du nicht deaktivieren.

## 3. Grundeinstellungen

**Admin → Einstellungen → Website**

- Vornamen des Paares, Datum und Uhrzeit der Hochzeit, Ort (Kurzform), Titel der Website.
- **Zusage möglich bis** – die Frist. Danach können Gäste ihre Antwort nur noch ansehen, nicht ändern.
  Du kannst Antworten weiterhin stellvertretend ändern (siehe 11).
- Kontakt-E-Mail (wird Gästen bei Fragen und nach der Frist angezeigt).
- Foto-Einstellungen: Uploads an/aus, „Gast-Fotos erst nach Freigabe sichtbar“, Speicher-Obergrenze,
  maximale Dateigröße.
- **Adresse der Website für QR-Codes** (`public_url`) – siehe 7. **Vor dem Drucken setzen!**

## 4. Programmpunkte

**Admin → Programm**

- Lege jeden Teil der Feier an: z. B. „Standesamt“, „Feier“, „Brunch am Sonntag“ – mit Titel, Beginn,
  Ende, Ort, Adresse und Beschreibung.
- Häkchen **„Gäste geben für diesen Programmpunkt eine Zusage ab“**: nur dann erscheint der Punkt im
  Zusageformular. Ohne Häkchen ist er ein reiner Info-Punkt (z. B. „Sektempfang“).
- Mit den Pfeilen änderst du die Reihenfolge.
- Wer zu welchem Punkt eingeladen ist, legst du beim Haushalt fest (5).

## 5. Haushalte und Gäste anlegen

Ein **Haushalt** ist eine Einladung mit **einem** Code – z. B. „Familie Müller“ oder „Oma Erna“.

**Admin → Gäste → Neuer Haushalt**

1. **Name der Einladung** (so sieht ihn der Gast, z. B. „Liebe Familie Müller“).
2. **Einladungen:** Häkchen bei allen Programmpunkten, zu denen dieser Haushalt eingeladen ist.
3. **Zusätzliche Begleitpersonen:** wie viele Personen der Haushalt selbst noch dazu eintragen darf
   (0 = keine „+1“).
4. **Kinder dürfen selbst eingetragen werden:** an, wenn die Familie ihre Kinder selbst ergänzen soll.
5. Rechte „Darf Blogbeiträge schreiben“ / „Darf Fotos hochladen“ (6).
6. **Interne Notiz** – sieht nur ihr Admins.
7. **Haushalt anlegen**. Der neue **Code** wird angezeigt (z. B. `SONNE-48217`).

Danach auf derselben Seite **Personen** hinzufügen (Vorname, Nachname, Kind ja/nein, Begleitperson
ja/nein, Essen). Trage **immer mindestens eine Person** ein – ein Haushalt ohne Personen kann nicht
antworten.

Gut zu wissen:
- Von euch angelegte Personen können Gäste nicht löschen oder umbenennen; selbst ergänzte Begleitungen
  und Kinder schon.
- Nimmst du einem Haushalt eine Einladung weg, werden die Antworten zu diesem Punkt gelöscht.
- Bearbeiten zwei Admins gleichzeitig denselben Haushalt, bekommt der zweite einen Hinweis statt die
  Änderung des ersten zu überschreiben.
- Ändere Personen möglichst **bevor** die Einladungen rausgehen.

## 6. Rechte an Gäste vergeben (Blog, Fotos)

Im Haushalt (**Admin → Gäste → Haushalt öffnen**):

- **Darf Blogbeiträge schreiben** – der Haushalt sieht im Blog „Neuer Beitrag“ und kann eigene Beiträge
  bearbeiten und löschen (fremde nie).
- **Darf Fotos hochladen** – der Haushalt sieht unter Fotos „Fotos hochladen“. Gast-Fotos erscheinen erst
  nach deiner Freigabe (10), wenn das in den Einstellungen so eingestellt ist.

Rechte wirken sofort – auch für bereits angemeldete Gäste.

## 7. Codes und QR-Codes drucken

**Vorher unbedingt:** Unter **Admin → Einstellungen** die **Adresse der Website für QR-Codes** auf eure
endgültige Adresse setzen, z. B. `https://hochzeit.example.de`. Sonst führen die QR-Codes auf eine
Vercel-Adresse. Mach einen **Testdruck** und scanne einen QR-Code mit dem Handy: Er muss auf
`https://<eure-domain>/l#…` führen und dich direkt anmelden.

**Admin → Codes & QR**

- Liste aller Haushalte mit Code. **Alle drucken** öffnet einen Druckbogen mit Name, Code und QR-Code je
  Haushalt; mit den Kästchen kannst du einzelne Haushalte auswählen.
- Drucken über den Browser (Strg/Cmd + P), ausschneiden, in die Einladungskarten legen.
- **Code verloren?** Code einfach noch einmal ablesen oder neu drucken.
- **Code gestohlen / Handy verloren?** **Neuer Code** erzeugen: Der alte Code und alle damit angemeldeten
  Geräte sind sofort ungültig. Den neuen Code musst du dem Haushalt neu geben.
- **Alle Gäste abmelden** – z. B. nach der Hochzeit. Gäste können sich mit ihrem Code wieder anmelden.

## 8. Inhalte, Datenschutz und Impressum

**Admin → Inhalte**

- **Startseite** – Begrüßungstext unter Namen und Countdown.
- **Location** – Ort, Anreise, Parken, Übernachtung.
- **Datenschutz** und **Impressum** – öffentlich sichtbar, auch ohne Anmeldung. Vor dem Livegang **alle
  Stellen in eckigen Klammern `[…]`** ersetzen (Name, Anschrift, Kontakt, Regionen von Vercel/Turso).
  Lass die Datenschutzerklärung im Zweifel kurz prüfen.

Texte schreibst du in **Markdown**: `**fett**`, `*kursiv*`, `## Überschrift`, `- Aufzählung`,
`[Linktext](https://…)`. HTML wird bewusst nicht ausgeführt. Mit **Vorschau** siehst du das Ergebnis.

## 9. Blog

**Admin → Blog** (oder als Gast mit Schreibrecht: **Blog → Neuer Beitrag**)

- Titel, optional Kurzbeschreibung und Adresse (Slug), Text in Markdown, optional ein **Titelbild** aus den
  freigegebenen Fotos.
- **Entwurf** sehen nur Autor:in und Admins; **Veröffentlichen** macht den Beitrag für alle Gäste sichtbar.
- Auf der Beitragsseite gibt es für Autor:in und Admins den Knopf **Beitrag bearbeiten**.
- Admins können alle Beiträge bearbeiten und löschen, Gäste nur ihre eigenen.

## 10. Fotos

**Admin → Fotos**

- Oben siehst du, wie viel Speicherplatz belegt ist. Ab der eingestellten Obergrenze werden Uploads
  freundlich abgelehnt (Standard 800 MB – unter dem Gratis-Limit von Vercel Blob).
- Reiter „ausstehend“: Gast-Fotos prüfen → **Freigeben** oder **Ablehnen**. Nur freigegebene Fotos sehen
  alle Gäste.
- **Als Paarfoto** setzt das Foto in den Torbogen auf der Startseite.
- Bildunterschrift und Album kannst du nachträglich ändern; Fotos lassen sich löschen (inkl. Datei).
- Eigene Fotos lädst du über **Fotos hochladen** hoch – sie sind sofort freigegeben.
- Hochgeladene Fotos werden automatisch verkleinert; Standortdaten (GPS) und Kameradaten werden entfernt.
- iPhone-Fotos (HEIC) funktionieren von allen Geräten aus. Große HEIC-Dateien (über ca. 3,8 MB) kann
  nur Safari selbst verkleinern; von Android/Windows aus solche Fotos bitte als JPEG speichern.

## 11. Zusagen verfolgen und Catering-Export

**Admin → Übersicht** zeigt: Rücklauf (wie viele Haushalte geantwortet haben), Zusagen je Programmpunkt
(Erwachsene/Kinder), Essenswünsche, Allergien (nur mit Einwilligung des Haushalts), Haushalte ohne Antwort,
letzte Änderungen, fällige Löschfristen und eine Warnung, wenn der Foto-Speicher fast voll ist.

**Admin → Gäste**: Suche und Filter nach Antwortstatus. Im Haushalt kannst du über **Zusage
stellvertretend bearbeiten** für Gäste antworten (z. B. für Oma per Telefon) – auch nach der Frist.

**Admin → Export** (Dateien bitte vertraulich behandeln, sie enthalten Gesundheitsdaten):

| Datei | Für wen |
|---|---|
| **Gästeliste** (CSV) | euch: alle Personen, Status je Programmpunkt, Essen, Allergien, Nachrichten |
| **Catering mit Namen** (CSV) | Caterer, wenn er die Plätze zuordnen soll: je Programmpunkt alle Zugesagten mit Essen/Allergien |
| **Catering anonym** (CSV) | Caterer im Normalfall: nur Anzahlen je Essen und Allergie, ohne Namen |
| **Komplette Sicherung** (JSON) | euch: Sicherung aller Inhalte (ohne Codes und Passwörter) |

CSV-Dateien öffnest du in Excel, Numbers oder LibreOffice (Trennzeichen Semikolon, UTF-8).
Ein Gast kann seine eigenen Daten auf der Zusage-Seite herunterladen; für eine Auskunft auf Anfrage gibt
es unter Export die **Auskunft für einen Haushalt**.

Allergien werden nur gespeichert, wenn der Haushalt die Einwilligung angehakt hat – ohne Häkchen kann der
Gast keine Allergie eintragen.

## 12. Wenn etwas schiefgeht

| Problem | Lösung |
|---|---|
| Gast sagt „Code passt nicht“ | Code unter **Codes & QR** prüfen (Groß/klein, Leerzeichen und ein Tippfehler im Wort sind egal). Nach 10 Fehlversuchen ist das Gerät 15 Minuten gesperrt. |
| Gast hat Code verloren | Code ablesen und weitergeben bzw. QR neu drucken. |
| Code in falschen Händen | **Neuer Code** (7). |
| Hinweis „Gerade gibt es sehr viele Anmeldeversuche“ | Jemand probiert massenhaft Codes. Die Sperre läuft nach 15 Minuten von selbst aus; angemeldete Gäste sind nicht betroffen. Das Dashboard zeigt, ob die Sperre aktiv war. |
| Gast meldet „Jemand hat die Antwort gerade geändert“ | Zwei Geräte desselben Haushalts haben gleichzeitig gespeichert. Seite neu laden, prüfen, noch einmal speichern. |
| Admin hat Passwort vergessen | Ein anderer Admin legt unter Einstellungen ein neues Konto an und deaktiviert das alte. |

## 13. Nach der Hochzeit: Löschfristen

Vereinbart ist (PLAN §8):
- **Zusagen, Allergien, Essenswünsche, Nachrichten, Gästeliste:** 3 Monate nach der Hochzeit löschen.
- **Fotos und Blog:** 12 Monate nach der Hochzeit löschen.

Die Website löscht **nicht automatisch** (ein falsch eingetragenes Datum soll nichts vernichten). Das
Dashboard erinnert dich, sobald eine Frist erreicht ist.

So gehst du vor (**Admin → Einstellungen → Datenschutz → Link „Datenschutz & Löschfristen“**, Adresse `/admin/einstellungen/datenschutz`):
1. Vorher unter **Export** die **Komplette Sicherung** und ggf. die Gästeliste herunterladen und sicher
   (offline) aufbewahren – oder bewusst darauf verzichten.
2. Bereich **Planungsdaten:** Häkchen „Sicherung heruntergeladen“ setzen, das Wort `LÖSCHEN` eintippen,
   bestätigen. Gelöscht werden alle Haushalte, Personen, Zusagen, Allergien, Nachrichten und
   Gast-Anmeldungen. Codes funktionieren danach nicht mehr.
3. Nach 12 Monaten Bereich **Fotos & Blog** – genauso. Dabei werden auch die Fotodateien im Speicher
   gelöscht.
4. Zum Schluss (wenn die Website nicht mehr gebraucht wird): Vercel-Projekt, Blob-Store und Turso-Datenbank
   (inkl. Backups) löschen.

Admins, Programmpunkte, Seiten und Einstellungen bleiben bei den Löschstufen erhalten.
