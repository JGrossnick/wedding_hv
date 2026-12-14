# Datenmodell

Quelle der Wahrheit: `src/db/schema.ts` · Migrationen: `drizzle/` (generiert) · Einstellungen: `src/db/settings-keys.ts` · Statistik: `src/lib/stats/`.

## Übersicht

```mermaid
erDiagram
  households ||--o{ guests : "hat"
  households ||--o{ household_events : "eingeladen zu"
  events ||--o{ household_events : ""
  guests ||--o{ rsvps : "antwortet"
  events ||--o{ rsvps : ""
  households ||--o| household_responses : "Nachricht/Version"
  households ||--o{ sessions : ""
  admins ||--o{ sessions : ""
  sessions |o--o{ rsvps : "zuletzt geändert von"
  admins |o--o{ posts : "Autor"
  households |o--o{ posts : "Autor"
  photos |o--o{ posts : "Titelbild"
  admins |o--o{ photos : "Uploader/Prüfer"
  households |o--o{ photos : "Uploader"

  households { int id PK; text display_name; text code_hash UK; text code_hint; text encrypted_code; bool can_post; bool can_upload; int max_companions; bool children_allowed; int version }
  guests { int id PK; int household_id FK; text first_name; text last_name; bool is_child; bool is_companion; bool added_by_household; text diet; text allergies; int sort_order }
  events { int id PK; text title; text starts_at; text ends_at; text location_name; text address; bool rsvp_enabled; int sort_order }
  household_events { int household_id PK; int event_id PK }
  rsvps { int guest_id PK; int event_id PK; text status; text updated_by_session FK }
  household_responses { int household_id PK; text message; text submitted_at; text allergy_consent_at; int version }
  posts { int id PK; text slug UK; text author_kind; text status; text published_at }
  photos { int id PK; text blob_pathname UK; int bytes; int thumb_bytes; text status }
  sessions { text id PK; text subject_kind; int household_id FK; int admin_id FK; text expires_at }
  admins { int id PK; text name; text password_hash; bool disabled }
```

Ohne Beziehungen: `pages` (slug PK), `settings` (key PK), `login_attempts`, `audit_log`.

## Entscheidungen

| Thema | Entscheidung | Begründung |
|---|---|---|
| Login-Einheit | `households` = Einladung = ein Gast-Code. Admins in eigener Tabelle. | Rollen sauber getrennt; kein „role“-Feld, das versehentlich Admin-Rechte geben kann. |
| Codes | Nur `code_hash` (HMAC, UNIQUE). `encrypted_code` (AES-GCM, AAD = Haushalts-ID) nur für den Druckbogen, `code_hint` = letzte 2 Ziffern zur Wiedererkennung. | A2 / Harte Regel 3. |
| Einladungen | `household_events` (Haushalt × Programmpunkt). Alle Personen eines Haushalts sind zu denselben Punkten eingeladen. | A7; einfacher als pro Person, entspricht realen Einladungen. |
| Zusagen | `rsvps` pro Person × Programmpunkt; **fehlende Zeile = „offen“**. | Neue Programmpunkte/Gäste brauchen keine Daten-Nachpflege. |
| Essen/Allergien | Direkt an `guests` (statt eigener `guest_details`-Tabelle), gilt für alle Programmpunkte. | 1:1-Beziehung → keine eigene Tabelle nötig. |
| Freitext & Version | `household_responses` (1:1 zu Haushalt) mit `version` für die optimistische Sperre beim Zusageformular. `households.version` gilt für Admin-Bearbeitungen. | Logik-Regel 6: zwei Handys eines Haushalts. |
| Begleitung/Kinder | Begleitpersonen und Kinder sind normale `guests` mit `is_companion`/`is_child`. | Gleiche Zusage-/Essenslogik für alle. |
| Info-Programmpunkte | `events.rsvp_enabled = false` → erscheint im Ablauf, aber nicht in Zusage und Statistik. | z. B. „Sektempfang“. |
| Zeit | Alle Zeitstempel ISO-8601-Text in UTC mit ms (`…T12:00:00.000Z`), Default per `strftime`, `updated_at` via `$onUpdateFn`. | Sortier-/vergleichbar als Text, Turso-kompatibel. Anzeige in `Europe/Berlin` (Setting `timezone`). |
| Sitzungen | `sessions.id` = SHA-256 des Cookie-Tokens; Cascade beim Löschen von Haushalt/Admin. | Widerrufbar; DB-Leck verrät keine gültigen Tokens. |
| Autoren/Uploader | `*_kind` + zwei nullable FKs mit `ON DELETE SET NULL`. | Beiträge/Fotos bleiben erhalten, wenn ein Haushalt gelöscht wird. |
| Einstellungen | `settings` als Text-Key/Value; Typen, Defaults, Validierung in `settings-keys.ts` (zod). Ungültige Werte → Default + Hinweis. | A10; Website bleibt immer darstellbar. |
| Datenschutz | `login_attempts.ip_hash` statt IP; `audit_log.details` nie mit Codes/Passwörtern. | DSGVO-Datensparsamkeit. |

## Wo wird was erzwungen?

| Regel | Datenbank (Constraint) | App (DAL / Server Action) |
|---|---|---|
| Referenzielle Integrität, Cascade/Set-null | ✅ FKs (libSQL setzt `foreign_keys=ON` standardmäßig, per Test geprüft) | – |
| Erlaubte Werte (`diet`, `status`, `author_kind`, `scope` …) | ✅ CHECK `in (…)` | zod mit denselben Konstanten aus `schema.ts` |
| Booleans nur 0/1, Pflichtnamen nicht leer, `max_companions` 0–20, Bytes ≥ 0, `content_type` `image/*`, Slug-Format `[a-z0-9-]`, `ends_at ≥ starts_at` | ✅ CHECK | zod (freundliche Fehlermeldungen) |
| Sitzung gehört genau einem Subjekt; Autor/Uploader passt zur Art; veröffentlichter Artikel hat Datum | ✅ CHECK | – |
| Eindeutigkeit Code-Hash, Slug, Blob-Pfad, Admin-Name (case-insensitiv) | ✅ UNIQUE | – |
| Gast antwortet nur für eingeladene Programmpunkte des **eigenen** Haushalts (Regel 2) | ❌ (bräuchte Trigger) | ✅ DAL; Statistiken ignorieren verwaiste Zeilen |
| Frist (Regel 3) | ❌ | ✅ Server Action gegen Setting `rsvp_deadline` |
| Max. Begleitpersonen / Kinder erlaubt (Regel 4) | ❌ (zählt über Zeilen) | ✅ Server Action in Transaktion |
| Rechte Blog/Upload, nur eigene Beiträge (Regel 5) | ❌ | ✅ DAL |
| Versionsprüfung (Regel 6) | Spalte `version` | ✅ `UPDATE … WHERE version = ?` → 0 Zeilen = Konflikt-Hinweis |
| Foto-Limits (Regel 7) | Bytes ≥ 0, `image/*` | ✅ Settings `upload_max_bytes`, `photo_storage_limit_bytes` + `getPhotoStorageUsage` |
| Einladung entfernt → alte `rsvps` | ❌ | Aufräumen in der Server Action (Statistik zählt sie ohnehin nicht) |

## Statistik-Regeln (`src/lib/stats/queries.ts`)

- Gezählt werden nur Kombinationen Gast × Programmpunkt mit Einladung und `rsvp_enabled = 1`.
- Fehlende Zusage = „offen“. Erwachsene/Kinder getrennt (`is_child`).
- Essenswünsche und Allergienliste: nur `zugesagt`. Allergien nur, wenn nach `trim` nicht leer.
- „Haushalte ohne Antwort“: eingeladene Haushalte mit offenen Kombinationen (`keine` / `teilweise`); eingeladene Haushalte ohne Personen gelten als offen, bis sie absenden.
- Speicherverbrauch: Hauptdatei + Vorschau aller Fotos, auch ausstehender/abgelehnter (bis sie gelöscht sind).
- CSV (`csv.ts`): `;`, CRLF, UTF-8 mit BOM, Quoting nach RFC 4180, Formel-Injektion durch führendes `'` entschärft.

## Seed

`scripts/seed.ts` – nur lokal (`file:`) oder mit `SEED_ALLOW=1`, nie bei `VERCEL_ENV=production`. Idempotent; gibt neue Demo-Codes einmalig aus. Legt keinen Admin an.
