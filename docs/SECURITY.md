# Sicherheitskonzept `wedding_hv` (verbindlich für Phase 2)

Stand: 14.12.2026 · Rolle: Security & Datenschutz · Grundlage: `docs/PLAN.md`, Next.js-16-Doku in
`node_modules/next/dist/docs/` (authentication, authentication-with-cache-components, data-security,
content-security-policy, proxy).

„MUSS“ = verbindlich, wird im Audit (Phase 3, §15) geprüft. „SOLL“ = dringend empfohlen, Abweichung
im PR begründen. „KANN“ = optional.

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

## 2. Bausteine in `src/lib/auth/` (fertig, getestet)

| Datei | Inhalt |
|---|---|
| `codes.ts` | `generateGuestCode()`, `normalizeGuestCode()`, `hashGuestCode()`, `codeEntropyInfo()`, `encryptCodeForPrint()`, `decryptCodeForPrint()`, `GUEST_CODE_DIGITS` |
| `code-words.ts` | kuratierte Wortliste (416 Wörter, Regeln im Dateikopf, per Test erzwungen) |
| `password.ts` | `hashPassword()`, `verifyPassword()`, `passwordNeedsRehash()`, `verifyPasswordAgainstDummy()`, `passwordSchema` |
| `tokens.ts` | `generateSessionToken()`, `hashSessionToken()`, `isWellFormedSessionToken()`, `sessionCookieName()`, `sessionCookieOptions()`, `SESSION_COOKIE_NAMES`, `SESSION_POLICY`, `newSessionExpiry()`, `isSessionExpired()`, `computeSessionRenewal()`, `hashIp()` |
| `rate-limit.ts` | `decideRateLimit()`, `rateLimitMessage()`, `RATE_LIMITS`, Rechenhilfen für §3 |
| `secrets.ts` | `readSecret()` – prüft `CODE_PEPPER`/`SESSION_SECRET` (fehlt → Fehler; Production ≥ 32 Zeichen; Vercel-Production keine Beispielwerte) |

Diese Module importieren bewusst **nicht** `server-only`, damit `scripts/seed.ts` (tsx) sie nutzen
kann. `src/lib/dal.ts` und alle Module mit DB-Zugriff **MÜSSEN** `import "server-only"` haben.

### Secrets
- `SESSION_SECRET` (≥ 32 Zeichen, `openssl rand -base64 32`): HMAC für IP-Pseudonyme. Rotation
  unkritisch (nur Rate-Limit-Zähler werden kurz zurückgesetzt).
- `CODE_PEPPER` (≥ 32 Zeichen): HMAC der Gast-Codes + HKDF-Schlüssel für Druck-Codes.
  **Nie ändern, nachdem Codes erzeugt wurden** – sonst sind alle Codes ungültig und müssen neu
  gedruckt werden. In Vercel für *Production* und *Preview* unterschiedliche Werte setzen; Preview
  bekommt nie echte Daten.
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

**Empfehlung: 5 Ziffern (`SONNE-482177`).** Begründung: Faktor 10 mehr Sicherheit (25 Tage statt
2,5 Tage gegen verteilte Angreifer), aber nur eine Ziffer mehr – und fünfstellige Zahlen kennt in
Deutschland jede:r von der **Postleitzahl**. Ein zweites Wort oder mehr Ziffern wären für ältere
Gäste spürbar schwerer. Umstellung: `GUEST_CODE_DIGITS = 5` in `codes.ts` – **nur bevor** Codes gedruckt
werden. Entscheidung liegt beim Brautpaar (offene Frage).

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
- Bei Erfolg wird nichts über die IP gespeichert. `households.last_login_at` darf gesetzt werden.
- Client-IP auf Vercel: `x-real-ip` bzw. erster Eintrag von `x-forwarded-for` (von Vercel gesetzt;
  **bitte beim Deployment verifizieren**). Lokal/fehlend → `"unknown"`.
- `login_attempts` bei jedem Login-Aufruf aufräumen: Einträge älter als 24 h löschen.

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
- **Empfehlung: Benutzername + Passwort** (Benutzername z. B. Vorname; `autocomplete="username"` /
  `"current-password"` → Passwort-Manager funktionieren). PLAN sah nur ein Passwortfeld vor – siehe
  offene Fragen. Falls nur Passwort gewünscht: gegen *alle* Admin-Hashes prüfen (immer alle, ≤ 4).
- Ablauf wie 4.1 mit `kind: "admin"`; unbekannter Name → `verifyPasswordAgainstDummy()` (gleiche
  Laufzeit), gleiche Fehlermeldung „Name oder Passwort stimmt nicht.“.
- Nach Erfolg: `passwordNeedsRehash()` → neu hashen. Sitzung `role="admin"`, 14 Tage.
- Audit-Log: `admin_login` (Admin-ID, Zeit) – ohne IP.

### 4.4 Erst-Einrichtung (erster Admin, `/admin/setup`)
- Nur möglich, solange `admins` **leer** ist. Prüfung in der Seite **und** in der Server Action,
  Anlage in einer Transaktion (`INSERT … WHERE NOT EXISTS (SELECT 1 FROM admins)`), damit zwei
  parallele Requests nicht zwei „erste“ Admins anlegen.
- Zusätzlich **Setup-Token**: Env `ADMIN_SETUP_TOKEN` (≥ 32 Zeichen, nur bis zur Einrichtung
  gesetzt). Formular verlangt den Token; Vergleich mit `timingSafeEqual` über SHA-256 beider Werte.
  Fehlt die Variable → Setup-Seite zeigt „Einrichtung ist deaktiviert“ (404-artig). Grund: Zwischen
  Deployment und Einrichtung könnte sonst ein Fremder den ersten Admin anlegen.
- Nach der Einrichtung: `ADMIN_SETUP_TOKEN` in Vercel löschen. Weitere Admins legt ein Admin im
  Admin-Bereich an (Passwort setzt die Person selbst über einen einmaligen Einladungslink oder der
  Admin vergibt ein Startpasswort, das beim ersten Login geändert werden muss).
- Rate-Limit wie Admin-Login.

---

## 5. Sitzungsverwaltung (DB-Sitzungen)

Tabellen (Vorgabe an Data Scientist, Namen anpassbar):
- `sessions`: `id_hash TEXT PK` (= `hashSessionToken(token)`), `role` (`guest|admin`),
  `household_id` (FK, `ON DELETE CASCADE`, nur Gast), `admin_id` (FK, `ON DELETE CASCADE`, nur Admin),
  `created_at`, `expires_at`, `last_used_at` (optional, auf Tagesgenauigkeit). CHECK: genau eine der
  beiden FKs passend zur Rolle.
- `login_attempts`: `id`, `kind` (`guest|admin`), `ip_hash` (32 hex), `success` (0/1), `created_at`;
  Indizes `(kind, created_at)` und `(kind, ip_hash, created_at)`. Keine eingegebenen Codes/Namen!
- `households`: `code_hash TEXT UNIQUE NOT NULL`, `code_print_enc TEXT` (aus `encryptCodeForPrint(code,
  householdId)`), `code_created_at`.
- `admins`: `username UNIQUE`, `display_name`, `password_hash`, `created_at`, `last_login_at`.
- `audit_log`: `actor_type`, `actor_id`, `action`, `target_type`, `target_id`, `created_at` – keine
  Inhalte (keine Allergien, keine Namen im Freitext).

Regeln:
- Cookie enthält nur das zufällige Token; die DB nur dessen Hash. Gültig = Eintrag existiert und
  `!isSessionExpired()`. Abgelaufene Einträge beim Lesen löschen bzw. beim Login aufräumen.
- **Session-Fixation:** bei jedem Login neues Token; vorhandenes Cookie-Token vorher löschen.
- **Gleitende Verlängerung:** `computeSessionRenewal()` (Gast: < 90 Tage Rest → wieder 180 Tage,
  absolut max. 400 Tage; Admin: < 7 Tage Rest → 14 Tage, absolut max. 30 Tage). Cookies dürfen nur in
  Server Actions/Route Handlern gesetzt werden, **nicht beim Rendern** (Next-Doku „Avoiding
  side-effects during rendering“). Daher: Verlängerung (DB-Update + neues Cookie mit
  `sessionCookieOptions(role, newExpiry)`) im gemeinsamen Action-Wrapper der DAL (§7) – Gäste lösen
  ohnehin regelmäßig Actions aus (Zusage). Beim reinen Lesen keine Schreibzugriffe.
- **Widerruf:**
  - Code neu erzeugen → neuer `code_hash`/`code_print_enc` **und** `DELETE FROM sessions WHERE
    household_id = ?` in derselben Transaktion.
  - Haushalt löschen → Kaskade. Rechte (`can_post`/`can_upload`) wirken sofort, weil die DAL sie bei
    jedem Request frisch liest (nie im Cookie oder in `use cache` ablegen).
  - Admin löschen → Kaskade; Passwort ändern → alle anderen Sitzungen dieses Admins löschen.
  - Admin-Funktion „Alle Gäste abmelden“ (z. B. nach der Hochzeit): `DELETE FROM sessions WHERE role='guest'`.
- **Logout:** Server Action (POST, nie GET-Link): DB-Eintrag löschen, `cookies().delete(name)`,
  `redirect("/login")`.

---

## 6. `proxy.ts` (nur optimistisch)

Zweck: Unangemeldete früh umleiten, damit nicht einmal die statische Hülle ausgeliefert wird.
**Keine DB-Abfrage im Proxy** (läuft auch bei Prefetches).

```ts
// src/proxy.ts  (Node-Runtime, Default-Export oder `export function proxy`)
const PUBLIC_PATHS = ["/login", "/l", "/admin/login", "/admin/setup", "/datenschutz", "/impressum"];
// Logik:
// 1. isPublic(pathname) → NextResponse.next()  (genauer Vergleich oder pathname.startsWith(p + "/"))
// 2. Cookie vorhanden?  SESSION_COOKIE_NAMES.some(n => isWellFormedSessionToken(req.cookies.get(n)?.value))
// 3. fehlt:
//    - /api/*        → 401 (JSON {error:"unauthorized"}), keine Umleitung
//    - /admin/*      → redirect /admin/login
//    - sonst         → redirect /login   (kein ?next= mit beliebigen URLs; falls gewünscht nur
//                      relative Pfade erlauben: /^\/(?!\/)[\w\-/]*$/ → sonst "/")
// 4. sonst NextResponse.next()  (+ CSP-Header, falls Nonce-Variante, §12)
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|fonts/).*)"],
};
```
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
  | { kind: "admin"; sessionId: string; adminId: number; displayName: string };

export const getSession: () => Promise<Viewer | null>   // React cache(): 1× DB pro Render-Durchlauf
export async function requireViewer(): Promise<Viewer>          // sonst redirect("/login")
export async function requireGuest(): Promise<Extract<Viewer,{kind:"guest"}>>  // Admin → redirect("/admin")
export async function requireAdmin(): Promise<Extract<Viewer,{kind:"admin"}>>  // sonst redirect("/admin/login")
export async function requirePermission(p: "post" | "upload"): Promise<Viewer> // Admin immer ok; Gast nach Flag, sonst forbidden/Fehler
export async function withSessionRenewal(viewer: Viewer): Promise<void>        // nur in Actions/Route Handlern (§5)
```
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
3. Geteilte Inhalte (Seiten, Blog, Programmpunkte) dürfen in **nicht exportierten** `'use cache'`-
   Funktionen liegen (`cacheTag("pages")`, nach Änderung `updateTag`). Die exportierte Funktion prüft
   vorher die Sitzung (Muster aus `authentication-with-cache-components.md` Step 4).
4. **Zusagen, Allergien, Essenswünsche, Haushaltsdaten: kein `'use cache'` / `'use cache: remote'`**
   (Gesundheitsdaten nicht in Server-Caches). Immer frisch per DAL lesen.
5. Cache-Keys und Tags sind Klartext: nur IDs, nie Codes, Tokens, Namen oder Allergien.
6. `'use cache: private'` nur für reine Anzeige (z. B. Begrüßungsname in der Navigation), mit
   `cacheLife` `stale ≥ 30 s` für Prefetching. Hinweis: Nach Widerruf kann der Browser diese Anzeige
   bis zur `stale`-Zeit weiter zeigen; Daten und Actions prüfen trotzdem sofort.
7. Client Components importieren die DAL nie; sie bekommen DTOs als Props/Context.

---

## 8. Server Actions und Route Handler

Jede Server Action ist ein öffentlicher POST-Endpunkt (auch ohne UI aufrufbar). **MUSS:**
1. Erste Zeile: passende `require…()` aus der DAL. Die Prüfung der Seite gilt nicht für die Action.
2. Eingaben mit **zod** `safeParse` (FormData → Objekt). Strings mit `max()`, IDs als `z.coerce.number().int().positive()`, Enums als `z.enum`. Unbekannte Felder ignorieren.
3. **IDOR:** Haushalt/Autor kommt aus der Sitzung, nie aus dem Formular. Ressourcen laden und
   Besitz prüfen (Gast ändert nur eigene Zusage, nur eingeladene Programmpunkte, nur eigene Posts/Fotos).
4. Fachregeln serverseitig: Frist (Logik-Regel 3), Maximalzahlen (4), Versionsprüfung (6).
5. Rückgabe: nur `{ ok, message, fieldErrors }` – keine DB-Zeilen.
6. Fehler: freundliche deutsche Meldung; Details nur ins Server-Log ohne personenbezogene Daten.
7. Mutationen nur per POST (Actions), nie per GET/Render.

**CSRF:** Next.js lässt Server Actions nur per POST zu und vergleicht `Origin` mit `Host`/
`X-Forwarded-Host`; zusammen mit `SameSite=Lax` genügt das. `experimental.serverActions.allowedOrigins`
**nicht** setzen. **Route Handler mit POST/PUT/DELETE haben diesen Schutz nicht** → dort `Origin`
selbst prüfen (`request.headers.get("origin") === new URL(request.url).origin`, sonst 403) – oder
besser Mutationen nur als Server Actions bauen.

Rate-Limiting auch für teure Actions (Upload: z. B. max. 30 Fotos/Stunde/Haushalt).

---

## 9. Foto-Auslieferung (`/api/foto/[id]`)

- Blob-Store ist **privat**; Blob-URLs/Pfadnamen nie an den Client geben.
- Route Handler `GET`: `getSession()` → sonst 401. `id` mit zod validieren. Foto aus DB laden;
  sichtbar, wenn `approved` **oder** Uploader = Viewer **oder** Admin; sonst 404 (nicht 403).
- Variante per Query `?v=thumb|full` (zod-Enum) → gespeicherter Pfad; `get(pathname, { access: "private" })`
  aus `@vercel/blob`, Stream durchreichen.
- Header: `Content-Type` aus DB (nur `image/webp`/`image/jpeg`), `Cache-Control: private, max-age=86400`
  (nie `public`/`s-maxage` – sonst cacht das CDN für alle), `X-Content-Type-Options: nosniff`,
  `Content-Disposition: inline`, `Content-Security-Policy: default-src 'none'; sandbox`.
- Blob-Pfade zufällig (`photos/<uuid>.webp`), keine Namen/Dateinamen der Uploader.

## 10. Upload-Prüfung

- Recht: `requirePermission("upload")`; Speicher-Obergrenze (Upload-Stopp bei 80 % des Blob-Limits,
  Logik-Regel 7) **vor** der Verarbeitung prüfen.
- Größe: Server Actions haben standardmäßig 1 MB Body-Limit (`experimental.serverActions.bodySizeLimit`),
  Vercel-Functions ca. 4,5 MB Request-Body (**bitte prüfen**). Handyfotos sind größer → **Client
  verkleinert vorher** (Canvas → JPEG/WebP, max. 2560 px, < 4 MB) und lädt einzeln hoch. Serverseitig
  hartes Limit (z. B. 4 MB) trotzdem prüfen.
- **Magic Bytes** prüfen (nicht `file.type`/Endung): JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP
  `RIFF….WEBP`, HEIC (`ftypheic`/`ftypmif1`) nur falls sharp es kann. Danach `sharp(buf).metadata()`:
  Format in Allowlist, Pixelzahl begrenzen (`limitInputPixels` z. B. 50 MP; Dekompressionsbombe).
- **Neucodierung mit sharp** (Pflicht): `.rotate()` (EXIF-Ausrichtung anwenden) → `.resize({ width: 1600,
  withoutEnlargement: true })` → `.webp({ quality: 80 })`; Vorschau 400 px. sharp übernimmt Metadaten
  nur mit `.withMetadata()`/`.keepMetadata()` – **nie aufrufen**: so werden **EXIF inkl. GPS**, Kamera-
  Seriennummern usw. entfernt. Test: hochgeladenes Bild mit GPS → Ausgabe ohne EXIF.
- Original wird nicht gespeichert. Dateiname des Uploads wird nicht gespeichert.
- Moderation: Gast-Uploads `approved = false` bis Admin freigibt (A9); Uploader darf eigene Fotos löschen
  (inkl. Blob-Datei).

## 11. Markdown ohne XSS (Blog, Seiten)

Empfehlung (Vorschlag, nichts installiert): **`react-markdown`** (+ optional `remark-gfm`) **ohne**
`rehype-raw`. react-markdown erzeugt React-Elemente, kein `dangerouslySetInnerHTML`; rohes HTML im
Markdown wird standardmäßig ignoriert. Zusätzlich:
- `urlTransform`/`allowedElements` restriktiv: Links nur `https:`, `mailto:`, relative Pfade
  (Standard-`defaultUrlTransform` entfernt `javascript:`); externe Links mit `rel="noopener noreferrer"`.
- Bilder nur aus `/api/foto/<id>` (eigene Fotos) – externe Bild-URLs entfernen (Tracking/IP-Leak, CSP).
- Kein `dangerouslySetInnerHTML` im ganzen Projekt (Audit-Grep). Falls doch HTML nötig: `rehype-sanitize`.
- Rendern serverseitig in Server Components (kein Markdown-Parser im Client-Bundle).

## 12. Security-Header und CSP

Bereits in `next.config.ts`: `X-Robots-Tag`, `X-Frame-Options: DENY`, `nosniff`,
`Referrer-Policy: same-origin`, `Permissions-Policy`, HSTS. Ergänzen:
`Cross-Origin-Opener-Policy: same-origin` und `Content-Security-Policy` (unten). `Permissions-Policy`
bleibt bei `camera=()`: Fotos vom Handy kommen über `<input type="file" accept="image/*">`, das braucht
keine Kamera-Berechtigung der Seite.

**CSP – Abwägung laut Next-Doku:**
- *Nonce*: stärkste Variante, aber **jede Seite muss dynamisch rendern**; Partial Prerendering/statische
  Hülle ist laut Doku **inkompatibel**, kein CDN-Caching. Widerspricht Cache Components + `partialPrefetching`.
- *Statisch* (in `next.config.ts`): braucht `'unsafe-inline'` für `script-src`, weil Next Inline-Skripte
  für die Hydration nutzt. Schützt trotzdem viel: keine fremden Quellen, kein `eval`, kein Framing,
  `form-action`, `base-uri`, `object-src`.
- Experimentelles **SRI** ist eine Alternative, aber experimentell.

**Entscheidung: statische CSP** (passt zu Cache Components). Das Restrisiko (Inline-Skript-Injektion)
wird durch React-Escaping, Markdown ohne HTML (§11) und keine `dangerouslySetInnerHTML` abgedeckt.

```ts
const isDev = process.env.NODE_ENV === "development";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",      // blob: für Upload-Vorschau, data: für QR-Code-Bilder
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");
// headers(): { key: "Content-Security-Policy", value: csp }
```
Karten (Location): kein eingebettetes Google-Maps-iframe (Tracking, CSP); stattdessen statisches
Bild/Text + Link „In Karten-App öffnen“.

## 13. Logging ohne personenbezogene Daten

- Nie loggen: Codes (auch falsche Eingaben), Tokens, Passwörter, Cookies, IPs (Klartext), Namen,
  Allergien, Freitexte, Request-Bodies.
- Erlaubt: Ereignisart, interne IDs, Fehlerklasse, Dauer. Beispiel `console.warn("login_failed", { kind: "guest" })`.
- Vercel-Laufzeitlogs enthalten Pfade/IPs der Plattform – daher Codes nie in URLs (QR nutzt `#`).
- `audit_log` nur für Admin-Aktionen (Code neu erzeugt, Haushalt gelöscht, Export, Foto freigegeben).

## 14. Datenschutz-Funktionen (Kurzfassung, Details in `DATENSCHUTZ-ENTWURF.md`)
Einwilligungs-Checkbox vor Allergie-Angaben (Art. 9) · Export/Auskunft pro Haushalt · Löschfunktion
„nach der Hochzeit“ (alles außer Fotos/Blog, oder alles) · Fotos durch Uploader löschbar · Hinweis
Datenschutz auf Login-Seite verlinkt.

---

## 15. Prüfliste Security-Audit (Phase 3)

**Zugriff**
- [ ] Alle Routen außer `/login`, `/l`, `/admin/login`, `/admin/setup`, `/datenschutz`, `/impressum` leiten ohne Cookie um (E2E über Route-Liste).
- [ ] Mit **gefälschtem** Cookie im gültigen Format: keine Inhalte aus der DB im HTML/RSC-Payload (statische Hülle prüfen, auch `?_rsc`-Requests).
- [ ] `/api/foto/*` ohne Sitzung 401, fremdes nicht freigegebenes Foto 404, `Cache-Control: private`.
- [ ] Jede `"use server"`-Datei: DAL-Aufruf als erste Aktion, zod, Besitzprüfung, schmale Rückgabe (Grep `"use server"`).
- [ ] Gast A kann Zusage/Post/Foto von Haushalt B nicht ändern (IDs manipulieren).
- [ ] Nach Frist: Zusage-Action lehnt ab. Maximalzahlen serverseitig.
- [ ] Gast-Session auf `/admin/*` und Admin-Actions → abgewiesen.
- [ ] `ADMIN_SETUP_TOKEN` fehlt → Setup gesperrt; mit vorhandenem Admin → gesperrt; paralleles Setup → nur ein Admin.

**Login & Sitzung**
- [ ] 11. Fehlversuch derselben IP in 15 min gesperrt; Erfolg setzt Zähler nicht zurück; globale Sperre bei 200.
- [ ] Code neu erzeugen → altes Cookie sofort ungültig. Logout löscht DB-Eintrag.
- [ ] Cookie: `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, kein `Domain`.
- [ ] DB enthält keine Klartext-Codes/Tokens/Passwörter; `code_print_enc` mit anderer Haushalts-ID nicht entschlüsselbar.
- [ ] QR-Login: Fragment taucht in keinem Server-Log auf; Adresszeile nach Login ohne Code.

**Eingaben & Ausgabe**
- [ ] Markdown mit `<script>`, `<img onerror>`, `[x](javascript:alert(1))` → harmlos.
- [ ] Upload: `.html` als `.jpg`, SVG, Polyglot, 100-MP-Bild, Bild mit GPS → abgewiesen bzw. ohne EXIF gespeichert.
- [ ] Kein `dangerouslySetInnerHTML`, kein `eval`, keine externen Ressourcen (Netzwerk-Tab).
- [ ] Header vorhanden (CSP, HSTS, XFO, nosniff, Referrer-Policy, X-Robots-Tag); `poweredByHeader` aus.
- [ ] Route-Handler mit POST prüfen `Origin`.

**Secrets & Betrieb**
- [ ] `CODE_PEPPER`/`SESSION_SECRET` in Production gesetzt, ≥ 32 Zeichen, keine Beispielwerte, Preview ≠ Production.
- [ ] Keine Secrets im Repo/Build-Output (`grep -r` über `.next/static`).
- [ ] Logs enthalten keine Codes, IPs, Namen, Allergien (Stichprobe Vercel-Logs nach Testlogins).
- [ ] `npm audit --omit=dev` ohne hohe Funde; Next.js auf aktuellem Patch-Stand.
- [ ] Löschfunktion entfernt DB-Daten **und** Blob-Dateien; Export enthält nur eigene Haushaltsdaten.

---

## Abweichungen (Umsetzung Phase 2a)

Bewusste Abweichungen der Implementierung von dieser Spezifikation (Next-Doku hat Vorrang):

1. **Status-Codes unter Cache Components:** `notFound()`/`redirect()` innerhalb gestreamter
   Suspense-Grenzen liefern HTTP 200 mit Not-Found-Inhalt bzw. Client-Redirect (Next-Verhalten bei
   Streaming). Der Proxy liefert für Seiten ohne Cookie echte 307 und für `/api/*` echte 401;
   `/api/fotos/*` prüft die Sitzung selbst (401/404 mit echtem Status).
2. **Foto-Route:** `/api/fotos/[id]` (Vollbild) und `/api/fotos/[id]/thumb` statt `/api/foto/[id]?v=…`
   – feste Pfade statt Query-Enum, gleiche Prüfungen und Header (`src/lib/photos.ts`).
3. **`ADMIN_SETUP_TOKEN` ≥ 32 Zeichen** wird nur in Production erzwungen (`readSetupToken()`); lokal
   ist `dev-setup-token` erlaubt. Ein falscher Setup-Token zählt als fehlgeschlagener Admin-Login.
4. **`login_attempts`:** Es werden nur Fehlversuche gespeichert (`success` immer 0); erfolgreiche
   Logins setzen den Zähler nicht zurück. Alte Einträge (> 24 h) werden beim Login gelöscht.
5. **Client-IP:** `x-real-ip` vor dem ersten Eintrag von `x-forwarded-for`; ungültige Werte → „unknown“.
6. **Rechte:** `requirePermission()` wirft `PermissionError` (Action liefert Fehlerzustand) statt
   `forbidden()` (experimentell). Admin-Login per `admins.name` (case-insensitiv eindeutig) statt
   `username`; `Viewer.displayName` = `admins.name`.
7. **Sitzungsverlängerung:** `renewCurrentSession()` (statt `withSessionRenewal(viewer)`) wird bisher
   nur in der Zusage-Action aufgerufen; abgelaufene Sitzungen werden beim Login aufgeräumt, nicht beim Lesen.
8. **Partial Prefetching:** `cookies()` kann beim Runtime-Prerender aufgelöst werden; die DAL ruft
   danach `await io()` auf, damit Sitzungsprüfung (Zeitvergleich + DB) nie im Prerender läuft.
9. **Datenmodell:** neue Spalten `guests.added_by_household` (vom Haushalt selbst angelegte
   Begleitungen/Kinder; nur diese darf der Haushalt umbenennen/entfernen) und
   `household_responses.allergy_consent_at` (Einwilligung Art. 9 DSGVO, eine pro Haushalt;
   Pflicht, sobald eine Allergie angegeben ist). Migration `drizzle/0001_rsvp_household_fields.sql`.

## Abweichungen (Umsetzung Phase 2b)

1. **Sitzungsverlängerung (ersetzt Punkt 7 oben):** `renewCurrentSession()` läuft jetzt in allen
   schreibenden Gast-Actions (Zusage, Blog speichern/löschen, Foto hochladen/löschen).
2. **Lokaler Speicher-Fallback:** `src/lib/storage/` kapselt put/get/del. Ohne `BLOB_READ_WRITE_TOKEN`
   und ohne `BLOB_STORE_ID` werden Fotos nach `.data/blob/` (gitignored) geschrieben; auf Vercel
   (`VERCEL` gesetzt) ohne Blob-Zugang wird stattdessen ein Fehler geworfen. Pfade sind auf
   `photos/<uuid>(-thumb).webp` beschränkt (kein Path-Traversal).
3. **Upload-Größe:** `serverActions.bodySizeLimit = "4mb"` (Vercel-Limit 4,5 MB). Der Browser
   verkleinert per Canvas auf ≤ 2048 px (kein Zusatzpaket); der Server prüft Magic Bytes, begrenzt auf
   min(`upload_max_bytes`, ~4 MB) und 50 MP, kodiert mit sharp neu (WebP, lange Kante
   `photo_max_dimension` – Standard 1600, max. 2048 – plus Thumbnail 480) **ohne Metadaten** (EXIF/GPS
   entfernt). Rate-Limit: 30 Uploads/h pro Haushalt, 300/h pro Admin. Speicherlimit
   `photo_storage_limit_bytes` wird vor und nach der Verarbeitung geprüft.
4. **Freigabe:** Admin-Uploads sind sofort `freigegeben`; Gast-Uploads `ausstehend`, außer
   `photos_require_approval` ist aus. Gäste löschen nur eigene Fotos (inkl. Blob).
5. **Neue Einstellungen:** `hero_photo_id` (nur freigegebene Fotos werden angezeigt; wird beim Löschen
   des Fotos zurückgesetzt) und `public_url` (Basis-URL für QR-Codes; sonst
   `VERCEL_PROJECT_PRODUCTION_URL`, sonst Host-Header).
6. **Codes:** Druck-Klartext AES-GCM mit Haushalts-ID als AAD. „Neuer Code“ ersetzt Hash/Hinweis/
   Druckwert, erhöht `households.version` und löscht alle Sitzungen des Haushalts in **einer**
   Transaktion. QR-Codes werden serverseitig als SVG erzeugt und als data-URI-`<img>` eingebunden
   (kein `dangerouslySetInnerHTML`); der Code steht nur im Fragment `/l#CODE`.
7. **Markdown-Vorschau** wird per Server Action gerendert (gleiche `react-markdown`-Pipeline wie die
   Anzeige, ohne rohes HTML); Titelbilder nur aus freigegebenen Fotos.
8. **Admins:** Deaktivieren nie für sich selbst und nie für den letzten aktiven Admin; Deaktivieren und
   Passwortwechsel löschen die betroffenen (bzw. alle anderen eigenen) Sitzungen; Audit-Log-Einträge
   `admin.disable/enable/password_change`, `sessions.logout_all_guests`.
9. **Ohne JavaScript:** Admin-Formulare nutzen `useActionState` mit `onSubmit`; ohne JS funktionieren
   sie nicht (bewusst, Verwaltung nur für das Brautpaar).
