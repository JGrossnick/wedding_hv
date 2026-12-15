# Design-System `wedding_hv`

Hell, ruhig, elegant – abgeleitet von der „Save the Date“-Karte (Bordeaux-Schreibschrift,
Aquarell-Blüten in Blush mit Salbeiblättern, Foto im Torbogen, viel Weiß).
Zielgruppe schließt ältere und sehbeeinträchtigte Gäste ein → **WCAG 2.2 AA** ist Pflicht.

Vorschau aller Bausteine (temporär, vor Release löschen): `/designsystem` und `/designsystem/admin` – nur mit `npm run dev` erreichbar (Production-Builds liefern 404).

## 1. Tokens (einzige Quelle: `src/app/globals.css`)

Alle Werte stehen im `@theme`-Block. Tailwind 4 erzeugt daraus Utilities
(`bg-accent`, `text-ink-muted`, `border-line-strong`, `fill-blush`, `font-script`, `shadow-card` …).
Die Standardfarben von Tailwind sind abgeschaltet (`--color-*: initial`) – **keine Hex-Werte oder
`gray-500` in Komponenten**, immer Tokens.

### Farben und Kontrast (gerechnet nach WCAG 2.x, relative Luminanz)

| Token | Hex | Verwendung | Kontrast |
|---|---|---|---|
| `bg` | `#FFFDFC` | Seitenhintergrund | – |
| `surface` | `#FFFFFF` | Karten, Felder | – |
| `surface-muted` | `#F8F0F2` | abgesetzte Flächen, Platzhalter | – |
| `ink` | `#363636` | Text, Überschriften | 11.92:1 auf bg · 10.78:1 auf surface-muted |
| `ink-muted` | `#5E5759` | Hilfetexte, Metadaten | 6.94:1 auf bg · 6.28:1 auf surface-muted |
| `accent` | `#7E3654` | Bordeaux: Namen, Datum, Buttons, Links | 8.14:1 auf bg · Weiß darauf 8.26:1 · 7.16:1 auf accent-soft |
| `accent-strong` | `#652A43` | Hover, aktiv | Weiß darauf 10.68:1 |
| `accent-soft` | `#F7ECEF` | ausgewählte Optionen, Info-Hinweis | (Fläche) |
| `focus` | `#652A43` | Fokus-Ring | 10.54:1 auf bg (≥ 3:1 nötig) |
| `line` | `#EFE5E8` | dekorative Linien | (nur Deko) |
| `line-strong` | `#8E8487` | Ränder von Eingabefeldern | 3.57:1 auf bg · 3.62:1 auf Weiß (≥ 3:1 nötig) |
| `blush` / `blush-deep` | `#EAD2D8` / `#DEBAC6` | Blüten, Verläufe | **nie Text** (1.73:1) |
| `sage` / `sage-light` | `#A9B8A3` / `#C8D3C4` | Blätter | **nie Text** (2.06:1) |
| `sage-ink` / `sage-soft` | `#56664F` / `#EEF2EC` | Salbei als lesbarer Text | 6.07:1 auf bg · 6.12:1 auf sage-soft |
| `success` / `-soft` | `#2E6B45` / `#E8F2EB` | Erfolg | 5.55:1 |
| `warning` / `-soft` | `#7F5200` / `#FBF1DC` | Warnung | 6.02:1 |
| `danger` / `-soft` | `#A3322A` / `#FBEAE8` | Fehler | 5.92:1 · Weiß auf danger 6.89:1 · 6.80:1 auf bg |

Gerenderte Prüfung (Playwright, alle sichtbaren Textknoten der Vorschau gegen ihren
tatsächlichen Hintergrund): 0 Verstöße. Farbe ist nie alleiniger Bedeutungsträger
(Status immer mit Icon + Text).

### Typografie

| Rolle | Schrift | Regeln |
|---|---|---|
| Namen, große Zierzeilen | **Great Vibes** (`font-script`) | wie die Schreibschrift der Karte; **nur ab ~28 px** und nur für Namen/Zier – nie für Fließtext, Buttons oder Navigation |
| Überschriften, Datum, Zahlen | **Cormorant Garamond** 400–600 (`font-serif`) | klassische Antiqua wie Datum/„SAVE THE DATE“ der Karte; wegen kleiner x-Höhe erst ab 24 px; Ziffern mit `lining-nums` |
| Fließtext, UI | **Source Sans 3** variabel (`font-sans`) | humanistische Grotesk mit großer x-Höhe und offenen Formen – deutlich besser lesbar als die geometrische Kartenschrift (Montserrat/Poppins-Stil); die gesperrten Versal-Labels („EINLADUNG FOLGT“-Stil) setzen wir ebenfalls darin |

Alle Schriften über `next/font/google` → beim Build geladen, **selbst gehostet**, zur Laufzeit keine
Anfrage an Google. Grundschrift **18 px** (`text-base` = 1.125rem, Zeilenhöhe 1.65); kleinste Stufe
`text-xs` = 15 px nur für Badges/gesperrte Versal-Labels, `text-sm` = 16 px für Metadaten.
Größen in `rem` → Browser-Zoom und Systemschriftgröße wirken.

### Weitere Tokens
- Radien: `rounded-sm/md/lg/xl` = 6 / 10 / 16 / 24 px; Buttons `rounded-full`.
- Schatten: `shadow-card` (Karten), `shadow-raised` (Menüs, Hover) – warm, sehr dezent.
- Breiten: `max-w-reading` (42rem, Lesetext/Formulare), `max-w-page` (72rem).
- Bewegung: `ease-gentle`; global abgeschaltet bei `prefers-reduced-motion: reduce`.

## 2. Farben an die Einladungskarte anpassen

Die Palette ist bereits von der Karte abgeleitet. Für spätere Änderungen (z. B. finale Einladung):

1. In `src/app/globals.css` nur diese Tokens ändern:
   - **Akzent:** `--color-accent`, `--color-accent-strong` (≈ 15–20 % dunkler), `--color-accent-soft` (sehr helle Tönung), `--color-focus` (= accent-strong).
   - **Deko:** `--color-blush`, `--color-blush-deep`, `--color-sage`, `--color-sage-light` (Ornamente, Torbogen-Platzhalter).
   - Optional Grundtöne: `--color-bg`, `--color-surface-muted`, `--color-ink`, `--color-ink-muted`, `--color-line`, `--color-line-strong`.
2. `themeColor` in `src/app/layout.tsx` auf den neuen `--color-bg`-Wert setzen.
3. Kontrast prüfen (Ziel: Text ≥ 4.5:1, `line-strong`/`focus` ≥ 3:1), z. B. mit
   <https://webaim.org/resources/contrastchecker/>, und die Tabelle oben aktualisieren.
   Faustregel: Akzent muss mit Weiß **und** auf `bg` ≥ 4.5:1 haben.
4. `/designsystem` ansehen (Farbfelder, Buttons, Formulare, Hinweise).

Schriften tauschen: in `src/app/layout.tsx` die `next/font/google`-Importe ändern; die Variablennamen
(`--font-great-vibes`, `--font-cormorant`, `--font-source-sans`) bleiben, dann muss nichts anderes angepasst werden.

## 3. Motive
- **Torbogen** (`ArchFrame`): Bild im oben runden Rahmen (`rounded-t-full`), optional Bogentext
  (wie „SAVE THE DATE“) und Blüten-Bouquet am unteren Rand. Ohne Bild: Blush→Salbei-Platzhalter.
- **Blüten-Ornamente** (`FloralSprig`, `FloralBouquet`, `Divider variant="floral"`): eigene, leichte
  SVGs (fünfblättrige Blüten + Salbeiblätter), Farben über Tokens; immer `aria-hidden`.
- **Outline-Herz** zwischen den Namen (`CoupleNames`), für Screenreader „und“.

## 4. Komponenten

`@/components/ui` (Design-System, Server Components außer `SubmitButton`):
`Button` (primary/secondary/ghost/danger · md 48 px / lg 56 px · `loading` · mit `href` als Link),
`SubmitButton` (Client, Ladezustand via `useFormStatus`), `Input`, `Textarea`, `Select` (nativ),
`Checkbox` (ganze Zeile klickbar), `RadioGroup` (große Karten, `fieldset`/`legend`, `orientation`),
`Field` (Label, Hilfe, Fehler; Render-Prop liefert `id`, `aria-describedby`, `aria-invalid`),
`FieldError`, `Card`, `Container`, `Heading`, `SectionTitle` (Dachzeile + Blüten-Zweig),
`Alert` (info/success/warning/danger, `role=status|alert`, `live="off"` für statische Hinweise),
`Badge`, `EmptyState`, `Divider` (line/floral), `FloralSprig`, `FloralBouquet`, `ArchFrame`,
`VisuallyHidden`, `Skeleton`, `SkeletonText`, Icons (`icons.tsx`), `cn`.

`@/components/layout`: `SiteHeader` (Namen als Prop, Reiter Home/Blog/Location/Fotos/Zusage,
`showAdminLink`, `logoutAction`), `SiteFooter` (Datenschutz, Impressum), `AdminShell`
(Seitenleiste mit allen Admin-Seiten), `SkipLink` (im Root-Layout), `Main` (`<main id="inhalt">`,
Sprungziel – **jede Seite/jedes Layout rendert genau ein `<Main>`**), `CoupleNames`,
Navigationskonfiguration `navigation.ts`.

`@/components/site` (nur Darstellung, Daten via Props): `Hero`, `Countdown` (Client),
`LoginCard`, `PostCard`, `PhotoGrid`, `EventCard`, Formatierer (`formatDateShort` …, Zeitzone Berlin).

## 5. Barrierefreiheits-Regeln
- Klickflächen ≥ 44 px (Buttons 48/56 px, Nav-Links 44 px, Menüpunkte mobil 56 px).
- Fokus: globaler 3-px-Ring in `focus` mit 3 px Abstand (`:focus-visible`), nie entfernen.
- Mobilmenü: Disclosure-Muster – `aria-expanded`/`aria-controls`, Fokus auf ersten Link beim
  Öffnen, Escape schließt und fokussiert den Button, Fokus verlassen schließt.
- Aktive Seite: `aria-current="page"` (Hauptnav + Admin-Nav). Wegen Cache Components liegt die
  Pfadabfrage (`usePathname`) in einer Suspense-Grenze mit identischem Fallback.
- Formulare: jedes Feld mit sichtbarem Label (`Field`), Fehler per `aria-describedby` + `aria-invalid`,
  optionale Felder werden als „(optional)“ markiert statt Pflichtfelder mit Sternchen.
- Countdown: keine Live-Region (würde jede Minute vorlesen); Text-Alternative für Screenreader.
- Bilder über geschützte Routen: `next/image` mit `unoptimized` (Optimierer kennt das Sitzungs-Cookie nicht).
