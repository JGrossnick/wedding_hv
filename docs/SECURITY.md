# Sicherheitskonzept `wedding_hv` (Ist-Stand nach Audit Phase 3)

Stand: 14.12.2026 · Rolle: Security & Datenschutz · Grundlage: `docs/PLAN.md`, Next.js-16-Doku in
`node_modules/next/dist/docs/` (authentication, authentication-with-cache-components, data-security,
content-security-policy, proxy).

Dieses Dokument beschreibt den **umgesetzten** Stand (die Abweichungen aus Phase 2a/2b sind
eingearbeitet). „MUSS“ = verbindlich für jede Änderung, „SOLL“ = dringend empfohlen, „KANN“ = optional.
Ergebnis des Audits: §16 · Release-Checkliste für Vercel: §17.

---

## 1. Bedrohungsmodell (kurz)

| Schutzgut | Beispiel | Schutzbedarf |
|---|---|---|
| Gesundheitsdaten (Art. 9 DSGVO) | Allergien/Unverträglichkeiten | **hoch** |
| Personendaten | Namen, Zusagen, Essenswünsche, Freitexte, Fotos (Gesichter) | mittel–hoch |
| Inhalte | Datum, Ort, Ablauf (Einbruchsrisiko: „alle sind auf der Feier“) | mittel |
| Konten | Admin-Zugänge (voller Zugriff, Export), Gast-Codes | hoch |

| Angreifer | Wahrscheinlich? | Wichtigste Maßnahme |
|---|---|---|
| Neugierige Dritte / Suchmaschinen | hoch | Nichts ohne Sitzung (A1), `noindex`, Fotos nur über geprüfte Route |
| Automatisiertes Raten von Gast-Codes (Bots, ggf. verteilt) | mittel | Code-Entropie + Rate-Limit pro IP + globale Bremse (§3) |
| Gast, der mehr sehen/ändern will als erlaubt (IDOR) | mittel | Rechte nur aus der DB-Sitzung, nie aus Formularfeldern (§8) |
| Gast mit Upload-/Blog-Recht lädt Schadinhalte hoch | niedrig–mittel | Upload-Prüfung + Neucodierung (§10), Markdown ohne HTML (§11), CSP (§12) |
| Datenbank-Leck (Turso-Token, Backup) | niedrig | Codes nur als HMAC, Passwörter scrypt, Tokens nur als SHA-256 |
| Verlorenes/gestohlenes Handy eines Gastes | mittel | Code neu erzeugen widerruft alle Sitzungen des Haushalts (§5) |
| Kompromittiertes Admin-Konto | niedrig | Lange Passwörter, Rate-Limit, 14-Tage-Sitzungen, Audit-Log |

Nicht im Fokus: gezielte staatliche Angreifer, DDoS (Vercel), Seitenkanäle auf der Plattform.

---

## 2. Bausteine (fertig, getestet)

| Datei | Inhalt |
|---|---|
| `src/lib/dal.ts` / `dal-core.ts` | Sitzung, Rechte, Login-Prüfung, Rate-Limit-Zählung, Audit (§7). `dal-core` ist request-frei (Temp-DB-Tests), `dal` die Hülle mit Cookies/Headern/Redirects. |
| `src/lib/cache-guard.ts` | Schlüssel für nicht exportierte `'use cache'`-Funktionen (§7 Regel 3, Audit F1) |
| `src/lib/security-headers.ts` | CSP und übrige Security-Header für `next.config.ts` (§12) |
| `src/lib/safe-redirect.ts` | `safeNextPath()` – nur relative interne Pfade für `?next=` |
| `src/lib/storage/` | privater Vercel Blob bzw. lokaler Ordner (nur ohne `VERCEL`), Pfad-Allowlist (§9) |
| `src/lib/uploads/` | Magic Bytes, Pixel-Limit, Neucodierung ohne Metadaten, Rate-Limit, Besitzprüfung (§10) |
| `src/lib/auth/client-ip.ts` | Client-IP aus `x-real-ip` / `x-forwarded-for` (nur für den IP-Hash) |
| `src/lib/auth/setup-token.ts` | `ADMIN_SETUP_TOKEN` lesen + zeitkonstant vergleichen (§4.4) |
| `codes.ts` | `generateGuestCode()`, `normalizeGuestCode()`, `hashGuestCode()`, `codeEntropyInfo()`, `encryptCodeForPrint()`, `decryptCodeForPrint()`, `GUEST_CODE_DIGITS` |
| `code-words.ts` | kuratierte Wortliste (416 Wörter, Regeln im Dateikopf, per Test erzwungen) |
| `password.ts` | `hashPassword()`, `verifyPassword()`, `passwordNeedsRehash()`, `verifyPasswordAgainstDummy()`, `passwordSchema` |
| `tokens.ts` | `generateSessionToken()`, `hashSessionToken()`, `isWellFormedSessionToken()`, `sessionCookieName()`, `sessionCookieOptions()`, `SESSION_COOKIE_NAMES`, `SESSION_POLICY`, `newSessionExpiry()`, `isSessionExpired()`, `computeSessionRenewal()`, `hashIp()` |
| `rate-limit.ts` | `decideRateLimit()`, `rateLimitMessage()`, `RATE_LIMITS`, Rechenhilfen für §3 |
| `secrets.ts` | `readSecret()` – prüft `CODE_PEPPER`/`SESSION_SECRET` (fehlt → Fehler; Production ≥ 32 Zeichen; Vercel-Production keine Beispielwerte) |

Die Module in `src/lib/auth/` (außer `setup-token.ts`) importieren bewusst **nicht** `server-only`,
damit `scripts/seed.ts` (tsx) sie nutzen kann. `src/lib/dal.ts` und alle Module mit DB-Zugriff
**MÜSSEN** `import "server-only"` haben.

### Secrets
- `SESSION_SECRET` (≥ 32 Zeichen, `openssl rand -base64 32`): HMAC für IP-Pseudonyme. Rotation
  unkritisch (nur Rate-Limit-Zähler werden kurz zurückgesetzt).
- `CODE_PEPPER` (≥ 32 Zeichen): HMAC der Gast-Codes + HKDF-Schlüssel für Druck-Codes.
  **Nie ändern, nachdem Codes erzeugt wurden** – sonst sind alle Codes ungültig und müssen neu
  gedruckt werden. *Production* und *Preview* nutzen dieselbe Turso-DB (Entscheidung Phase 4) →
  `CODE_PEPPER` dort **identisch** setzen; Previews deshalb per Deployment Protection schützen
  (`docs/RELEASE-CHECKLISTE.md` C).
- Keine Secrets in Code, Logs, Tests (Testwerte stammen aus `.env.example`), Fehlermeldungen oder
  Cache-Keys.

---

## 3. Gast-Code-Format, Entropie und Grenzwerte

Format `WORT-12345`: 416 Wörter × 10.000 = **4,16 Mio. Kombinationen (≈ 22 Bit)**.
Gültig sind ca. **60** Codes (ein Code pro Haushalt).

Erwartete Rateversuche bis 50 % Trefferwahrscheinlichkeit für *irgendeinen* gültigen Code:
k = C · (1 − 0,5^(1/60)) ≈ 1,15 % von C → **≈ 47.800 Versuche**.

Grenzwerte (`rate-limit.ts`): 10 Fehlversuche / 15 min / IP = 40 / h / IP; global ab 100 Fehlversuchen
in 15 min 2 s Verzögerung, ab **200 / 15 min Sperre aller Gast-Code-Logins** (= max. 800 Versuche/h,
egal wie viele IPs).

| Angreifer | 4 Ziffern (4,16 Mio.) | 5 Ziffern (41,6 Mio.) |
|---|---|---|
| 1 IP | ≈ 1.200 h ≈ **50 Tage** | ≈ 11.900 h ≈ **16 Monate** |
| 10 IPs | ≈ 120 h ≈ 5 Tage | ≈ 50 Tage |
| ≥ 20 IPs (globale Sperre greift) | ≈ 60 h ≈ **2,5 Tage** | ≈ 600 h ≈ **25 Tage** |
| ohne globale Bremse, 1.000 IPs | ≈ 1,2 h | ≈ 12 h |

Bewertung:
- Ohne globale Bremse sind kurze Codes gegen verteilte Angriffe (Botnetz) schwach – die globale
  Sperre ist daher **Pflicht**. Ihr Preis: Während eines Angriffs können sich *neue* Gäste nicht
  anmelden (bestehende Sitzungen laufen weiter, Admins haben eigenes Kontingent). Das Admin-Dashboard
  SOLL einen Hinweis zeigen, wenn die globale Sperre in den letzten 24 h aktiv war.
- Erfolgreiche Logins setzen Zähler **nicht** zurück (sonst könnte ein Gast mit eigenem Code
  unbegrenzt weiterraten). Gesperrte Versuche werden nicht gezählt (Sperre läuft von selbst aus).
- Mit 4 Ziffern reicht ein mehrtägiger verteilter Angriff für eine 50-%-Chance. Für eine private
  Hochzeitsseite ist ein solcher gezielter Aufwand unwahrscheinlich, aber nicht ausgeschlossen.

**Umgesetzt: 5 Ziffern (`SONNE-48217`, `GUEST_CODE_DIGITS = 5`).** Begründung: Faktor 10 mehr
Sicherheit (25 Tage statt 2,5 Tage gegen verteilte Angreifer), aber nur eine Ziffer mehr – fünfstellige
Zahlen kennt in Deutschland jede:r von der **Postleitzahl**. Nicht mehr ändern, sobald Codes gedruckt sind.
Admin-Logins haben eigene, strengere Grenzen (`RATE_LIMITS.admin`: 5/IP, Bremse ab 20, Sperre ab 50 pro
15 min). Das Dashboard zeigt, ob die globale Sperre in den letzten 24 h aktiv war.

Usability-Maßnahmen (umgesetzt in `normalizeGuestCode`): Groß/Klein, Leerzeichen, beliebige oder
fehlende Trennzeichen, Ziffern zuerst, O↔0 und I/L↔1, Umlaute, **ein Tippfehler im Wort** wird
automatisch korrigiert (Wortliste hat paarweise Abstand ≥ 2; das senkt die Entropie nicht, weil jede
Eingabe weiterhin genau einem Listen-Code entspricht). Eingabefeld: `inputmode="text"`,
`autocapitalize="characters"`, `autocomplete="off"`, `autocorrect="off"`, `spellcheck="false"`,
große Schrift, Beispiel „z. B. SONNE-48217“ als Hilfetext, nicht als Platzhalter.

---

## 4. Login-Abläufe

### 4.1 Gast mit Code (`/login`, Server Action `loginWithCode`)
```
Browser                     Server Action loginWithCode            DB
  │ POST code (Form) ───────►│ 1 zod: { code: string, max 64 }        │
  │                          │ 2 ipHash = hashIp(clientIp())          │
  │                          │ 3 Fehlversuche zählen (15 min) ───────►│ login_attempts
  │                          │ 4 decideRateLimit({kind:"guest",…})    │
  │                          │   gesperrt → Meldung (rateLimitMessage), KEIN neuer Eintrag
  │                          │   delayMs > 0 → warten                 │
  │                          │ 5 normalizeGuestCode → null? → Fehlversuch speichern, Fehlermeldung
  │                          │ 6 hashGuestCode → Haushalt suchen ────►│ households.code_hash (UNIQUE)
  │                          │   kein Treffer → Fehlversuch speichern, gleiche Fehlermeldung
  │                          │ 7 Sitzung anlegen: token=generateSessionToken(),
  │                          │   id_hash=hashSessionToken(token) ────►│ sessions
  │                          │ 8 cookies().set(sessionCookieName(), token, sessionCookieOptions("guest"))
  │ ◄── redirect("/") ───────│ 9 alte Sitzung aus evtl. vorhandenem Cookie löschen
```
- Eine einzige Fehlermeldung für Format- und Code-Fehler: „Dieser Code passt leider nicht. Bitte
  prüfe ihn auf deiner Einladungskarte.“ Kein Hinweis, ob das Wort existiert.
- Bei Erfolg wird nichts über die IP gespeichert. `login_attempts` enthält **nur Fehlversuche**
  (`success` immer 0); Erfolge setzen den Zähler nicht zurück. Einträge > 24 h werden bei jedem
  Login-Aufruf gelöscht.
- Client-IP (`client-ip.ts`): `x-real-ip`, sonst erster Eintrag von `x-forwarded-for`, ungültige Werte →
  `"unknown"`. Auf Vercel setzt die Plattform diese Header selbst; **ohne** Vercel davor kann ein
  Angreifer sie frei wählen und das Pro-IP-Limit umgehen (die globale Sperre greift weiterhin) –
  daher nur auf Vercel betreiben und nach dem Deployment prüfen (§17).

### 4.2 Gast per QR-Code (`/l#SONNE-48217`)
```
Kamera-App öffnet https://<domain>/l#SONNE-48217   (Fragment wird NICHT an den Server gesendet)
  /l liefert statische Client-Seite ──► liest location.hash
     ──► history.replaceState(null, "", "/l")    (Code sofort aus Adresszeile/Verlauf entfernen)
     ──► ruft dieselbe Server Action loginWithCode(code) auf (POST, gleiche Regeln wie 4.1)
     ──► Erfolg: router.replace("/")  ·  Fehler: Hinweis + Link zu /login mit Formular
```
- `/l` ist öffentlich, lädt keine Daten und zeigt bis zum Ergebnis nur „Du wirst angemeldet …“.
- Ohne JavaScript: Hinweistext mit Link auf `/login` (Code steht auf der Karte).
- QR-Codes erzeugt der Server nur auf `/admin/codes` (Admin), aus `decryptCodeForPrint`.

### 4.3 Admin (`/admin/login`, Server Action `loginAdmin`)
- **Name + Passwort** (`admins.name`, case-insensitiv eindeutig; `autocomplete="username"` /
  `"current-password"` → Passwort-Manager funktionieren).
- Ablauf wie 4.1 mit `kind: "admin"`; unbekannter **oder deaktivierter** Name →
  `verifyPasswordAgainstDummy()` (gleiche scrypt-Laufzeit, kein Timing-Leak), gleiche Fehlermeldung
  „Name oder Passwort stimmt nicht.“.
- Nach Erfolg: `passwordNeedsRehash()` → neu hashen. Sitzung `role="admin"`, 14 Tage (max. 30).
- Audit-Log: `admin.login` (Admin-ID, Zeit) – ohne IP.

### 4.4 Erst-Einrichtung (erster Admin, `/admin/setup`)
- Nur möglich, solange `admins` **leer** ist. Prüfung in der Seite **und** in der Server Action,
  Anlage in einer Transaktion (`INSERT … WHERE NOT EXISTS (SELECT 1 FROM admins)`), damit zwei
  parallele Requests nicht zwei „erste“ Admins anlegen.
- Zusätzlich **Setup-Token**: Env `ADMIN_SETUP_TOKEN` (in Production ≥ 32 Zeichen, sonst gilt er als
  nicht gesetzt; lokal ist `dev-setup-token` erlaubt). Vergleich mit `timingSafeEqual` über SHA-256
  beider Werte. Fehlt die Variable oder gibt es schon einen Admin → `/admin/setup` liefert „nicht
  gefunden“, die Action lehnt ab.
- Rate-Limit wie Admin-Login; ein falscher Setup-Token zählt als fehlgeschlagener Admin-Login.
- Nach der Einrichtung: `ADMIN_SETUP_TOKEN` in Vercel löschen. Weitere Admins legt ein Admin unter
  „Einstellungen“ mit Startpasswort an (die Person ändert es dort selbst).

---

## 5. Sitzungsverwaltung (DB-Sitzungen)

Tabellen (Details: `docs/DATENMODELL.md`):
- `sessions`: `id` PK (= `hashSessionToken(token)`), `subject_kind` (`household|admin`),
  `household_id` / `admin_id` (FK, `ON DELETE CASCADE`), `created_at`, `last_seen_at`, `expires_at`,
  `user_agent` (gekürzt auf 200 Zeichen; in der Datenschutzerklärung genannt).
- `login_attempts`: `scope` (`guest|admin`), `ip_hash` (HMAC), `success`, `created_at` – keine
  eingegebenen Codes/Namen.
- `households`: `code_hash` UNIQUE (HMAC mit `CODE_PEPPER`), `encrypted_code` (AES-GCM für den
  Druck, Haushalts-ID als AAD), `code_hint` (letzte 2 Zeichen, zur Zuordnung), `version`.
- `admins`: `name` (case-insensitiv eindeutig), `password_hash` (scrypt), `disabled`, `last_login_at`.
- `audit_log`: `actor`, `action`, `entity`, `entity_id`, `created_at` – keine Inhalte.

Regeln:
- Cookie enthält nur das zufällige Token; die DB nur dessen Hash. Gültig = Eintrag existiert und
  `!isSessionExpired()`. Abgelaufene Einträge beim Lesen löschen bzw. beim Login aufräumen.
- **Session-Fixation:** bei jedem Login neues Token; vorhandenes Cookie-Token vorher löschen.
- **Gleitende Verlängerung:** `computeSessionRenewal()` (Gast: < 90 Tage Rest → wieder 180 Tage,
  absolut max. 400 Tage; Admin: < 7 Tage Rest → 14 Tage, absolut max. 30 Tage). Cookies dürfen nur in
  Server Actions/Route Handlern gesetzt werden, **nicht beim Rendern** (Next-Doku „Avoiding
  side-effects during rendering“). Daher: `renewCurrentSession()` (DB-Update + neues Cookie) läuft in
  allen schreibenden Actions (Zusage, Blog, Fotos, Datenschutz-Löschung). Beim reinen Lesen keine
  Schreibzugriffe; abgelaufene Sitzungen gelten sofort als ungültig und werden beim nächsten Login
  aufgeräumt.
- **Widerruf:**
  - Code neu erzeugen → neuer `code_hash`/`encrypted_code`/`code_hint`, `version + 1` **und**
    `DELETE FROM sessions WHERE household_id = ?` in **einer** Transaktion.
  - Haushalt löschen → Kaskade. Rechte (`can_post`/`can_upload`) wirken sofort, weil die DAL sie bei
    jedem Request frisch liest (nie im Cookie oder in `use cache` ablegen).
  - Admin deaktivieren → dessen Sitzungen gelöscht, `lookupSession` lehnt deaktivierte Admins ab
    (nie sich selbst, nie den letzten aktiven Admin); Passwort ändern → alle anderen Sitzungen dieses
    Admins löschen. Audit: `admin.disable/enable/password_change`, `sessions.logout_all_guests`.
  - Admin-Funktion „Alle Gäste abmelden“ (z. B. nach der Hochzeit): `DELETE FROM sessions WHERE role='guest'`.
- **Logout:** Server Action (POST, nie GET-Link): DB-Eintrag löschen, `cookies().delete(name)`,
  `redirect("/login")`.

---

## 6. `proxy.ts` (nur optimistisch)

Zweck: Unangemeldete früh umleiten, damit nicht einmal die statische Hülle ausgeliefert wird.
**Keine DB-Abfrage im Proxy** (läuft auch bei Prefetches).

Umsetzung `src/proxy.ts`:
- Öffentlich: `/login`, `/l`, `/admin/login`, `/admin/setup`, `/datenschutz`, `/impressum`
  (genauer Vergleich oder Präfix + `/`); `/designsystem` nur in `next dev`.
- Wohlgeformtes Cookie (`__Host-hv_session` bzw. `hv_session`) → weiter. Sonst: `/api/*` → echte 401
  (JSON, `no-store`), `/admin/*` → 307 `/admin/login`, Rest → 307 `/login?next=<safeNextPath>`.
- Matcher: alles außer `_next/static`, `_next/image`, `__nextjs`, `favicon.ico`, `robots.txt`, `fonts/`.
- Status-Codes: Ohne Cookie liefert der Proxy echte 307/401. Mit gefälschtem Cookie entscheidet die
  DAL **innerhalb** gestreamter Suspense-Grenzen – dort liefert Next HTTP 200 mit Client-Redirect bzw.
  Not-Found-Inhalt (Streaming-Verhalten), aber ohne Daten (geprüft, §16).
- `/api` wird **nicht** ausgeschlossen (Foto-Route soll auch im Proxy geprüft werden).
- Server Functions sind POSTs auf die Seitenroute – der Matcher deckt sie mit ab; trotzdem prüft
  **jede** Action selbst (Next-Doku: Matcher-Änderungen können Abdeckung still entfernen).
- Optimistisch heißt: ein gefälschtes Cookie im richtigen Format passiert den Proxy. Deshalb §7.

---

## 7. Data Access Layer `src/lib/dal.ts`

Einzige Stelle für Sitzung und Rechte. `import "server-only"`. Gibt nur schmale DTOs zurück.

```ts
export type Viewer =
  | { kind: "guest"; sessionId: string; householdId: number; householdName: string;
      canPost: boolean; canUpload: boolean }
  | { kind: "admin"; sessionId: string; adminId: number; displayName: string }; // displayName = admins.name

export const getSession: () => Promise<Viewer | null>   // React cache(): 1× DB pro Render-Durchlauf
export async function requireViewer(): Promise<Viewer>          // sonst redirect("/login")
export async function requireGuest(): Promise<GuestViewer>      // Admin → redirect("/admin")
export async function requireAdmin(): Promise<AdminViewer>      // sonst redirect("/admin/login")
export async function requirePermission(p: "post" | "upload"): Promise<Viewer> // Admin immer; Gast nach Flag, sonst PermissionError
export async function renewCurrentSession(): Promise<void>      // nur in Actions/Route Handlern (§5)
```
`readSessionToken()` ruft nach `cookies()` zusätzlich `await io()` auf: Partial Prefetching kann
Cookies schon beim Runtime-Prerender auflösen – die Sitzungsprüfung (Zeitvergleich, DB) läuft so
immer im Request.
- `getSession`: Cookie lesen → `isWellFormedSessionToken` → `hashSessionToken` → Join `sessions` +
  `households`/`admins` → `isSessionExpired` → DTO. Mit React `cache()` umschließen (dedupliziert nur
  innerhalb eines Render-Durchlaufs; in Actions/Route Handlern läuft es jedes Mal – gewollt).
- Für Route Handler eine Variante ohne `redirect`: `getSession()` → `null` → 401/403.

**Cache Components (verbindlich):**
1. `cookies()` macht eine Komponente request-abhängig → sie **MUSS** hinter `<Suspense>` liegen
   (sonst Build-Fehler). Kein Top-Level-`await getSession()` im Layout (hält `{children}` auf);
   Layouts sind ohnehin keine Prüfstelle (rendern bei Navigation nicht neu).
2. **Statische Hülle enthält keine Inhalte aus der DB.** Begründung: Was außerhalb von Suspense steht
   oder in `use cache` ohne vorherige Sitzungsprüfung gerendert wird, landet in der vorgerenderten
   Hülle – und die bekommt auch, wer mit einem *gefälschten* Cookie am Proxy vorbeikommt. Daher:
   Jede Inhaltskomponente ruft **zuerst** `await requireViewer()` und erst danach die (gern gecachte)
   Datenfunktion. Auch Brautpaar-Namen/Datum/Ort im Header nur so. Die Hülle darf nur Navigation,
   Überschriften-Gerüst und Skeletons enthalten.
3. Geteilte Inhalte (Seiten, Blog, Programmpunkte, Einstellungen) dürfen in **nicht exportierten**
   `'use cache'`-Funktionen liegen (`cacheTag(...)`, nach Änderung `updateTag`). Die exportierte
   Funktion prüft vorher die Sitzung (Muster aus `authentication-with-cache-components.md` Step 4).
   **Zusätzlich MUSS** jede `'use cache'`-Funktion als erstes Argument `cacheGuardKey()` bekommen und
   als erste Anweisung `assertCacheGuard(guard)` aufrufen: Next registriert `'use cache'`-Funktionen
   intern als Server-Referenz; mit bekannter ID sind sie per `POST` + `Next-Action`-Header direkt
   aufrufbar – an der exportierten Hülle vorbei (Audit F1, Unit-Test erzwingt das Muster).
4. **Zusagen, Allergien, Essenswünsche, Haushaltsdaten: kein `'use cache'` / `'use cache: remote'`**
   (Gesundheitsdaten nicht in Server-Caches). Immer frisch per DAL lesen.
5. Cache-Keys und Tags sind Klartext: nur IDs, nie Codes, Tokens, Namen oder Allergien.
6. `'use cache: private'` nur für reine Anzeige (z. B. Begrüßungsname in der Navigation), mit
   `cacheLife` `stale ≥ 30 s` für Prefetching. Hinweis: Nach Widerruf kann der Browser diese Anzeige
   bis zur `stale`-Zeit weiter zeigen; Daten und Actions prüfen trotzdem sofort.
7. Client Components importieren die DAL nie; sie bekommen DTOs als Props/Context.

---

## 8. Server Actions und Route Handler

Jede Server Action ist ein öffentlicher POST-Endpunkt (auch ohne UI aufrufbar – Action-IDs stehen im
Client-Bundle). **MUSS:**
1. Erste Zeile: passende `require…()` aus der DAL. Die Prüfung der Seite gilt nicht für die Action.
   `requirePermission()` wirft `PermissionError`; die Action fängt ihn und meldet freundlich.
2. Eingaben mit **zod** `safeParse` (FormData → Objekt). Strings mit `max()`, IDs als `z.coerce.number().int().positive()`, Enums als `z.enum`. Unbekannte Felder ignorieren.
3. **IDOR:** Haushalt/Autor kommt aus der Sitzung, nie aus dem Formular. Ressourcen laden und
   Besitz prüfen (Gast ändert nur eigene Zusage, nur eingeladene Programmpunkte, nur eigene Posts/Fotos).
4. Fachregeln serverseitig: Frist (Logik-Regel 3), Maximalzahlen (4), Versionsprüfung (6).
5. Rückgabe: nur `{ ok, message, fieldErrors }` – keine DB-Zeilen.
6. Fehler: freundliche deutsche Meldung; Details nur ins Server-Log ohne personenbezogene Daten.
7. Mutationen nur per POST (Actions), nie per GET/Render.

**CSRF:** Next.js lässt Server Actions nur per POST zu und vergleicht `Origin` mit `Host`/
`X-Forwarded-Host` (fremder Origin → Abbruch, geprüft); zusammen mit `SameSite=Lax` genügt das.
Requests ganz ohne `Origin` lässt Next zu – Browser senden ihn bei POST immer.
`experimental.serverActions.allowedOrigins` **nicht** setzen. **Route Handler mit POST/PUT/DELETE haben diesen Schutz nicht** → dort `Origin`
selbst prüfen (`request.headers.get("origin") === new URL(request.url).origin`, sonst 403) – oder
besser Mutationen nur als Server Actions bauen.

Es gibt **keine** Route Handler mit POST/PUT/DELETE. Alle Route Handler sind GET und lesen nur
(einzige Nebenwirkung: Audit-Eintrag bei Exporten):

| Route | Wer | Antwort ohne Recht |
|---|---|---|
| `/api/fotos/[id]`, `/api/fotos/[id]/thumb` | Sitzung; nicht freigegebene nur Uploader/Admin | 401 / 404 |
| `/api/admin/export/[art]`, `/api/admin/export/haushalt/[id]` | Admin | 401 / 403 |
| `/api/meine-daten` (Selbstauskunft, Haushalt aus der Sitzung) | Gast | 401 / 403 |

Rate-Limits für teure Actions: Upload 30 Fotos/h pro Haushalt, 300/h pro Admin.

---

## 9. Foto-Auslieferung (`/api/fotos/[id]`, `/api/fotos/[id]/thumb`)

- Blob-Store ist **privat** (`access: "private"`); Blob-URLs/Pfadnamen verlassen den Server nie.
- `src/lib/photos.ts`: `getSession()` → sonst 401. `id` per zod. Sichtbar, wenn `freigegeben` **oder**
  Uploader-Haushalt = Viewer **oder** Admin; sonst 404 (nicht 403, Existenz wird nicht verraten).
- Header: `Content-Type` nur `image/webp`/`image/jpeg`, `Cache-Control: private, max-age=86400` (nie
  `public`/`s-maxage`), `nosniff`, `Content-Disposition: inline`, `Content-Security-Policy:
  default-src 'none'; sandbox`.
- Pfade `photos/<uuid>.webp` / `photos/<uuid>-thumb.webp` (Regex-Allowlist in `src/lib/storage/`,
  kein Path-Traversal; lokaler Ordner zusätzlich mit `path.resolve`-Prüfung). Keine Dateinamen der
  Uploader.
- **Speicher-Auswahl:** Blob, sobald `BLOB_STORE_ID` (OIDC) oder `BLOB_READ_WRITE_TOKEN` gesetzt ist.
  Lokaler Ordner `.data/blob/` nur, wenn **`VERCEL` nicht gesetzt** ist; auf Vercel ohne Blob-Zugang
  wirft `photoStorage()` einen Fehler statt still ins flüchtige Dateisystem zu schreiben (Unit-Test).

## 10. Upload-Prüfung

- Recht: `requirePermission("upload")`; `photo_uploads_enabled` (für Gäste); Rate-Limit (§8).
- Größe: `serverActions.bodySizeLimit = "4mb"` (Vercel-Limit 4,5 MB). Der Browser verkleinert per
  Canvas auf ≤ 2048 px; der Server begrenzt auf min(`upload_max_bytes`, ~4 MB).
- **Magic Bytes** (nie `file.type`/Endung): JPEG, PNG, WebP, HEIC. Danach `sharp(...).metadata()` mit
  `limitInputPixels` = 50 MP (Dekompressionsbombe, Unit-Test mit 72-MP-Kopf) und Format-Allowlist.
- **Neucodierung mit sharp** (Pflicht): `.rotate()` → `.resize(inside, lange Kante photo_max_dimension,
  Standard 1600, max. 2048)` → WebP; Vorschau 480 px. **Nie** `withMetadata()`/`keepMetadata()` → EXIF
  inkl. GPS, Kameradaten, ICC entfernt (Unit-Test). Original und Dateiname werden nicht gespeichert.
- Speicherlimit `photo_storage_limit_bytes` vor und nach der Verarbeitung (Logik-Regel 7).
- Moderation: Gast-Uploads `ausstehend` (außer `photos_require_approval` aus), Admin-Uploads sofort
  `freigegeben`. Gäste löschen nur eigene Fotos (DB + beide Dateien). `hero_photo_id` zeigt nur
  freigegebene Fotos und wird beim Löschen zurückgesetzt.

## 11. Markdown ohne XSS (Blog, Seiten)

Umsetzung `src/components/content/Markdown.tsx`: **`react-markdown` ohne `rehype-raw`, mit `skipHtml`**
(rohes HTML wird verworfen), nur in Server Components (Vorschau im Editor per Server Action
`previewMarkdown`, gleiche Pipeline).
- `urlTransform = safeMarkdownUrl`: Links nur `https:`, `mailto:`, interne Pfade (`/…`, nicht `//`
  oder `/\`) und `#anker`; alles andere (z. B. `javascript:`, `data:`, `vbscript:`) wird zu „kein Ziel“.
  Externe Links `target="_blank" rel="noopener noreferrer"`.
- Bilder nur `/api/fotos/<id>(/thumb)` – externe Bild-URLs werden verworfen (Tracking/IP-Leak, CSP).
- Titel, Auszüge, Bildunterschriften, Alben, Namen: normale React-Textknoten (escaped).
- Kein `dangerouslySetInnerHTML`, kein `eval` im Projekt (Audit-Grep). QR-Codes: serverseitig erzeugtes
  SVG als `data:`-URI in `<img>` (kein Inline-SVG-Markup).
- CSV-Exporte: Felder, die mit `= + - @ Tab CR` beginnen, bekommen ein führendes `'` (Formel-Injektion).

## 12. Security-Header und CSP

Umgesetzt in `src/lib/security-headers.ts`, eingebunden über `next.config.ts` → `headers()` für
`/:path*` (also auch `/api/*`), `poweredByHeader: false`:
`Content-Security-Policy`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy:
same-origin`, `X-Robots-Tag: noindex, nofollow, noarchive`, `X-Frame-Options: DENY`, `nosniff`,
`Referrer-Policy: same-origin`, `Permissions-Policy` (Kamera, Mikrofon, Standort, Payment, USB aus –
Fotos kommen über `<input type="file">`), `Strict-Transport-Security: max-age=63072000;
includeSubDomains` (ohne `preload`).

**CSP – Abwägung laut Next-Doku:** Nonces erzwingen dynamisches Rendern jeder Seite und sind mit
Partial Prerendering/Cache Components unvereinbar → **statische CSP**:
```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; media-src 'self';
worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; manifest-src 'self'
```
(`next dev` zusätzlich `'unsafe-eval'` und `ws:`/`wss:`). `'unsafe-inline'` für Skripte ist nötig
(Next-Hydration); das Restrisiko Inline-Injektion decken React-Escaping, Markdown ohne HTML und kein
`dangerouslySetInnerHTML` ab. Kein `upgrade-insecure-requests` (würde lokale http-Tests brechen; HSTS
erledigt das in Production). Karten: kein eingebettetes iframe, nur Link „In Karten-App öffnen“.

## 13. Logging ohne personenbezogene Daten

- Nie loggen: Codes (auch falsche Eingaben), Tokens, Passwörter, Cookies, IPs (Klartext), Namen,
  Allergien, Freitexte, Request-Bodies.
- Erlaubt: Ereignisart, interne IDs, Fehlerklasse, Dauer. Beispiel `console.warn("login_failed", { kind: "guest" })`.
- Vercel-Laufzeitlogs enthalten Pfade/IPs der Plattform – daher Codes nie in URLs (QR nutzt `#`).
- `audit_log` nur für Admin-Aktionen (Code neu erzeugt, Haushalt gelöscht, Export, Foto freigegeben).

## 14. Datenschutz-Funktionen (Details und Abgleich: `DATENSCHUTZ-ENTWURF.md` Teil C/D)
Einwilligung vor Allergie-Angaben (serverseitig Pflicht, `allergy_consent_at` pro Haushalt) ·
Selbstauskunft `/api/meine-daten` (Gast) und Auskunft pro Haushalt (Admin) · Löschung in zwei Stufen
unter `/admin/einstellungen/datenschutz` (Planungsdaten; Fotos inkl. Blob-Dateien + Blog), doppelt
bestätigt, Fristen 3/12 Monate im Dashboard · Uploader löschen eigene Fotos/Beiträge · Datenschutz und
Impressum auf jeder Seite verlinkt und ohne Sitzung erreichbar · Catering-Export auch ohne Namen.

---


## 15. Prüfliste Security-Audit (Ergebnis Phase 3)

Geprüft am Production-Build (`next build` + `next start`, eigene Temp-DB mit `SEED_FIXED_CODES=1`):
statisches Code-Review aller Routen/Actions/Route Handler plus direkte Angriffe mit curl/Playwright
(Action-IDs aus dem Server-Manifest, gefälschte Cookies, Gast-Cookie auf Admin-Actions, fremde IDs,
manipulierter `Origin`). Regressionstests: `tests/unit/security-audit.test.ts`,
`tests/e2e/security.spec.ts` (zusätzlich `access.spec.ts`, `uploads.test.ts`, `dal.test.ts` u. a.).

**Zugriff**
- [x] Alle Routen außer den öffentlichen leiten ohne Cookie um (Seiten 307, `/api/*` 401).
- [x] Gefälschtes Cookie im gültigen Format: keine DB-Inhalte im HTML, RSC-Payload (`?_rsc`) und in
      Segment-Prefetches (`Next-Router-Segment-Prefetch: /_tree|/_full|/__PAGE__`).
- [x] **Nach Fix F1:** `'use cache'`-Funktionen über ihre Action-ID ohne Daten (vorher: Leck).
- [x] `/api/fotos/*` ohne Sitzung 401, fremdes nicht freigegebenes Foto 404, `Cache-Control: private`.
- [x] Jede `"use server"`-Datei: DAL zuerst, zod, Besitzprüfung, schmale Rückgabe (Grep + Direktaufrufe).
- [x] Gast A ändert keine Zusage/Beiträge/Fotos von Haushalt B (fremde Gast-, Event-, Post-, Foto-IDs
      direkt gepostet → abgewiesen); nicht eingeladene Programmpunkte → abgewiesen.
- [x] Frist und Maximalzahlen serverseitig (`rules.ts`, Unit-Tests).
- [x] Gast- und gefälschte Sitzung auf alle 24 Admin-Actions → Umleitung `/admin/login`, keine Wirkung.
- [x] Setup: ohne Token gesperrt, mit vorhandenem Admin gesperrt, atomare Anlage (Unit-Test).

**Login & Sitzung**
- [x] 11. Fehlversuch derselben IP gesperrt (auch mit gültigem Code); andere IP weiter möglich;
      globale Sperre (Unit-Tests). Rate-Limit an allen Login-Wegen: `/login`, `/l` (gleiche Action),
      `/admin/login`, `/admin/setup`.
- [x] Kein Timing-Leak beim Admin-Namen (Dummy-scrypt). Einheitliche Fehlermeldungen.
- [x] Code neu erzeugen löscht alle Sitzungen des Haushalts (Transaktion). Logout löscht DB-Eintrag.
- [x] Cookie: `__Host-hv_session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, keine `Domain` (E2E).
- [x] DB: Codes nur HMAC, Tokens SHA-256, Passwörter scrypt; Druck-Code an Haushalts-ID gebunden.
- [x] QR-Login: Code nur im Fragment, `history.replaceState` entfernt ihn sofort.
- [x] Open Redirect: `?next=` nur über `safeNextPath()` (relative Pfade ohne `//`, `\`, Query).

**Eingaben & Ausgabe**
- [x] Markdown/Titel/Auszug mit `<script>`, `<img onerror>`, `javascript:`, `JaVaScRiPt:`, `data:`,
      `//host`, `/\host`, externen Bildern → als Text bzw. ohne Ziel gerendert.
- [x] Upload: HTML/SVG/Polyglot → abgewiesen; 72-MP-Kopf → abgewiesen; GPS/EXIF entfernt.
- [x] CSV-Injektion entschärft. Kein `dangerouslySetInnerHTML`, kein `eval`, keine externen Ressourcen.
- [x] **Nach Fix F2:** CSP, COOP, HSTS, XFO, nosniff, Referrer-Policy, X-Robots-Tag gesetzt (curl +
      E2E), kein `X-Powered-By`, keine CSP-Verstöße in der Browser-Konsole.
- [x] Keine Route Handler mit POST (nur GET, nur Lesen).
- [x] Fehlerseiten in Production ohne Stacktrace (nur `digest`).

**Secrets & Betrieb**
- [x] `readSecret()` erzwingt in Production ≥ 32 Zeichen, auf Vercel-Production keine Beispielwerte.
- [x] Keine Secrets im Build-Output (`grep` über `.next/static` und `.next/server` nach den Testwerten).
- [x] Server-Log nach Testlogins: nur `login_failed { kind }`, `login_rate_limited { kind, reason }`,
      Fehlerklassen – keine Codes, IPs, Namen, Allergien. *(Stichprobe in den Vercel-Logs nach dem
      Deployment wiederholen, §17.)*
- [~] `npm audit --omit=dev`: 4 „high“ – alle dieselbe transitive Abhängigkeit (F7).
- [x] Löschfunktion entfernt DB-Daten **und** Blob-Dateien (Unit-Test); Exporte nur eigene Daten.

---

## 16. Audit-Ergebnis Phase 3

| # | Fund | Schwere | Status | Test |
|---|---|---|---|---|
| F1 | Nicht exportierte `'use cache'`-Funktionen in `src/lib/content.ts` waren über ihre interne Server-Referenz-ID per `POST` + `Next-Action` **ohne Sitzung** aufrufbar (mit beliebigem wohlgeformtem Cookie nachgewiesen): Einstellungen (Namen, Datum, Ort, Kontakt), alle Seiten, veröffentlichte Beiträge und **alle** Programmpunkte inkl. Adressen – auch die, zu denen ein Haushalt nicht eingeladen ist. Voraussetzung: Kenntnis der ID (160 Bit, pro Build mit dem Server-Actions-Schlüssel gesalzen, nicht im Client-Bundle) – daher nicht „hoch“. | mittel | **behoben**: `src/lib/cache-guard.ts` (HMAC-Schlüssel aus `SESSION_SECRET` als erstes Argument, `assertCacheGuard` als erste Anweisung jeder Cache-Funktion) | `security-audit.test.ts` (F1, Muster-Prüfung aller Cache-Funktionen), `security.spec.ts` (F1) |
| F2 | CSP und `Cross-Origin-Opener-Policy` aus §12 waren nicht gesetzt. | mittel | **behoben**: `src/lib/security-headers.ts` | `security-audit.test.ts` (F2), `security.spec.ts` (Header + keine CSP-Verstöße) |
| F3 | `/designsystem` war auf Preview-Deployments und bei `next start` öffentlich (Proxy-Ausnahme) und enthält Demo-Inhalte mit den Namen des Paares und dem Datum; außerdem stand der Seiteninhalt trotz `notFound()` im Layout im RSC-Payload der 404 (Layout und Seite rendern parallel). | niedrig | **behoben**: nur noch in `next dev` (`src/lib/designsystem.ts`), Prüfung auch in den Seiten. Ordner vor Release löschen (§17). | `security-audit.test.ts` (F3), `security.spec.ts` (F3) |
| F4 | Datenschutz D3: Selbstauskunft für Gäste fehlte (nur Admin-Export). | mittel | **behoben**: `GET /api/meine-daten` + Link auf `/zusage` | `security.spec.ts` (D3: nur eigener Haushalt, 401 ohne Sitzung) |
| F5 | Datenschutz D7: Hinweis beim Foto-Upload fehlte. | niedrig | **behoben** (`/fotos/hochladen`) | – (reiner Text) |
| F6 | Seed-Texte Datenschutz/Impressum veraltet (User-Agent, 400-Tage-Obergrenze, Selbstauskunft fehlten). | niedrig | **behoben** (`scripts/seed.ts`, Platzhalter `[…]`) | E2E `access.spec.ts` (Seiten öffentlich) |
| F7 | `npm audit`: `zod` 4.1.11 transitiv über `@vercel/blob` → `@vercel/oidc` → `@vercel/cli-config` (GHSA-mrhx-c7xc-m3w5, Speicher-DoS bei großen Collections). Wird nur für lokale Vercel-CLI-Konfiguration genutzt, nicht mit Nutzereingaben erreichbar; eigenes `zod` ist 4.6.7. | niedrig | offen – bei Update von `@vercel/blob` erneut prüfen (ggf. `overrides`) | `npm audit --omit=dev` |
| F8 | Pro-IP-Rate-Limit vertraut `x-real-ip`/`x-forwarded-for`; nur hinter Vercel fälschungssicher. | niedrig | dokumentiert (§4.1, §17); globale Sperre begrenzt trotzdem | `request-helpers.test.ts` |
| F9 | Passwortwechsel prüft das aktuelle Passwort ohne Rate-Limit (nur mit gültiger Admin-Sitzung nutzbar). | niedrig | **behoben (Phase 4)**: `changeOwnPassword` nutzt das Admin-Rate-Limit (5 Fehlversuche/15 min/IP) | `admin-admins.test.ts` (F9) |
| F10 | Admin-Login-Sperre (50 Fehlversuche/15 min global) kann von außen ausgelöst werden → neue Admin-Logins kurz gesperrt (bestehende Sitzungen laufen weiter). | info | akzeptiert (Abwägung gegen Passwort-Raten) | `auth-rate-limit.test.ts` |
| F11 | Admin-Exporte sind GET: eine fremde Seite kann per Top-Level-Link einen Download + Audit-Eintrag auslösen, erhält den Inhalt aber nicht (SameSite=Lax, `attachment`, CORP). | info | akzeptiert | – |
| F12 | `households.code_hint` (letzte 2 Zeichen des Codes) im Klartext in der DB. | info | akzeptiert (Zuordnung beim Druck; Hash bleibt ohne Pepper wertlos) | – |
| F13 | CSP mit `'unsafe-inline'` für Skripte (statische CSP, §12). | info | akzeptiert (Next-Doku: Nonce nicht mit Cache Components) | – |

Ohne Befund geprüft: DAL vor jeder Datenquelle, zod + Rechte + Besitz in allen Actions, keine
personenbezogenen Daten in `use cache` (Zusagen/Allergien/Haushalte nie gecacht), Cache-Keys nur
IDs/Slugs (kein Vermischen zwischen Haushalten – Einladungen werden ungecacht gefiltert), Open
Redirect, Timing beim Login, Rate-Limit an allen Login-Wegen, Setup dicht, Code-Neuerzeugung widerruft
Sitzungen, Markdown/XSS, CSV, Upload-Prüfung, Pfad-Traversal, Blob privat + nur über geprüfte Route,
Cookies, Logging, Fehlerseiten, Secrets-Prüfung, kein stiller Storage-Fallback auf Vercel.

---

## 17. Release-Checkliste Sicherheit (Vercel)

**Umgebungsvariablen** (Vercel → Settings → Environment Variables; Production und Preview getrennt)
> Ersetzt durch die konsolidierte Liste `docs/RELEASE-CHECKLISTE.md` (Phase 4). Abweichung dort:
> Production und Preview teilen sich **eine** Turso-DB → `CODE_PEPPER` identisch, kein Seed, Preview
> nur mit Deployment Protection, Migrationen laufen auch bei Preview-Builds.
- [ ] `SESSION_SECRET`, `CODE_PEPPER`: je `openssl rand -base64 32`, nie Beispielwerte (`readSecret()`
      bricht sonst ab). `CODE_PEPPER` in Production und Preview identisch (gemeinsame DB) und nach dem
      Drucken nie mehr ändern.
- [ ] `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`: gemeinsame DB für Production und Preview; `SEED_ALLOW`
      nie setzen.
- [ ] Blob: Store als **privat** anlegen und mit dem Projekt verbinden (`BLOB_STORE_ID`/OIDC); ohne
      Verbindung schlagen Uploads bewusst fehl (kein Fallback ins Dateisystem).
- [ ] `ADMIN_SETUP_TOKEN` (≥ 32 Zeichen) nur bis zur Erst-Einrichtung setzen, danach **löschen** und
      neu deployen. `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` nicht setzen (zufällig pro Build ist besser).
- [ ] Keine Variablen mit `NEXT_PUBLIC_`-Präfix für Secrets.

**Deployment & Plattform**
- [ ] **Deployment Protection** für Preview-Deployments aktiv lassen bzw. einschalten (Vercel
      Authentication, „Standard Protection“) – Previews sollen nicht öffentlich sein. Production
      bleibt ohne Vercel-Schutz (Gäste melden sich per Code an).
- [ ] Ordner `src/app/designsystem/` löschen (Vorschau, nur in `next dev` erreichbar).
- [ ] Function-Region EU (z. B. `fra1`), Turso- und Blob-Region EU; Regionen in die
      Datenschutzerklärung eintragen. AV-Verträge (DPA) mit Vercel und Turso prüfen.
- [ ] Keine Vercel Web Analytics / Speed Insights / Log Drains aktivieren (Tracking, Regel 7).
- [ ] Nach dem ersten Deployment: Antwort-Header mit `curl -sI https://<domain>/login` prüfen (CSP,
      HSTS, XFO …), `x-real-ip` verifizieren (11 falsche Codes → Sperre, andere Leitung → erlaubt),
      Vercel-Logs nach Testlogins stichprobenartig auf Codes/Namen prüfen.

**Domain & `public_url`**
- [ ] Eigene Domain verbinden; `public_url` unter Admin → Einstellungen auf `https://<domain>` setzen
      **bevor** QR-Codes gedruckt werden (sonst `VERCEL_PROJECT_PRODUCTION_URL` bzw. Host-Header).
      Testdruck: QR-Code führt auf `https://<domain>/l#…`.
- [ ] HSTS enthält `includeSubDomains`: Nur verwenden, wenn **alle** Subdomains der Domain HTTPS
      sprechen – sonst bei einer geteilten Domain auf eine eigene Subdomain (z. B.
      `hochzeit.example.de`) ausweichen oder den Wert anpassen.

**Inhalte & Betrieb**
- [ ] Datenschutzerklärung und Impressum unter Admin → Inhalte ausfüllen (alle `[Platzhalter]`; der
      Seed überschreibt bestehende Seiten nicht).
- [ ] `npm audit --omit=dev` und Next.js-Patch-Stand prüfen.
- [ ] Nach der Hochzeit: Löschstufen ausführen (Sicherung vorher), danach Gäste abmelden; nach Ablauf
      der Fotofrist Vercel-Projekt, Blob-Store und Turso-DB (inkl. Backups/Point-in-Time) löschen.
