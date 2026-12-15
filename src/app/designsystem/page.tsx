/*
 * TEMPORÄRE VORSCHAU des Design-Systems – VOR DEM RELEASE ENTFERNEN
 * (ganzen Ordner src/app/designsystem löschen). Enthält nur Platzhalterdaten,
 * keine echten Gästedaten. Nicht verlinkt; robots: noindex (Root-Layout).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isDesignsystemEnabled } from "@/lib/designsystem";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Container,
  Divider,
  EmptyState,
  Field,
  Heading,
  Input,
  RadioGroup,
  SectionTitle,
  Select,
  Skeleton,
  SkeletonText,
  Textarea,
  VisuallyHidden,
  CameraIcon,
  CheckIcon,
  HeartIcon,
  CloseIcon,
} from "@/components/ui";
import { Main, SiteFooter, SiteHeader } from "@/components/layout";
import { EventCard, Hero, LoginCard, PhotoGrid, PostCard } from "@/components/site";

export const metadata: Metadata = { title: "Design-System (Vorschau)" };

// Platzhalter-Daten nur für diese Vorschau.
const COUPLE = "Viviane & Hannes";
const WEDDING = "2027-09-18T14:00:00+02:00";
const DEADLINE = "2027-07-01T23:59:00+02:00";

async function demoAction() {
  "use server";
  // Vorschau: tut absichtlich nichts.
}

const swatches = [
  { name: "bg", cls: "bg-bg", hex: "#FFFDFC", note: "Seitenhintergrund" },
  { name: "surface", cls: "bg-surface", hex: "#FFFFFF", note: "Karten, Felder" },
  { name: "surface-muted", cls: "bg-surface-muted", hex: "#F8F0F2", note: "abgesetzte Flächen" },
  { name: "ink", cls: "bg-ink", hex: "#363636", note: "Text · 11.9:1" },
  { name: "ink-muted", cls: "bg-ink-muted", hex: "#5E5759", note: "Hilfetext · 6.9:1" },
  { name: "accent", cls: "bg-accent", hex: "#7E3654", note: "Bordeaux · 8.1:1" },
  { name: "accent-strong", cls: "bg-accent-strong", hex: "#652A43", note: "Hover, Fokus" },
  { name: "accent-soft", cls: "bg-accent-soft", hex: "#F7ECEF", note: "Auswahl" },
  { name: "blush", cls: "bg-blush", hex: "#EAD2D8", note: "nur Deko" },
  { name: "blush-deep", cls: "bg-blush-deep", hex: "#DEBAC6", note: "nur Deko" },
  { name: "sage", cls: "bg-sage", hex: "#A9B8A3", note: "nur Deko" },
  { name: "sage-ink", cls: "bg-sage-ink", hex: "#56664F", note: "Salbei-Text · 6.1:1" },
  { name: "line-strong", cls: "bg-line-strong", hex: "#8E8487", note: "Feldrand · 3.6:1" },
  { name: "success", cls: "bg-success", hex: "#2E6B45", note: "Erfolg" },
  { name: "warning", cls: "bg-warning", hex: "#7F5200", note: "Warnung" },
  { name: "danger", cls: "bg-danger", hex: "#A3322A", note: "Fehler" },
];

function PreviewSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-line py-16 sm:py-20">
      <Container>
        <SectionTitle id={id} title={title} align="left" size="md" ornament={false} />
        <div className="mt-8">{children}</div>
      </Container>
    </section>
  );
}

export default function DesignSystemPage() {
  // Auch hier prüfen: Layout und Seite rendern parallel – sonst landet der Inhalt im RSC-Payload der 404.
  if (!isDesignsystemEnabled()) notFound();
  return (
    <>
      <SiteHeader coupleNames={COUPLE} showAdminLink logoutAction={demoAction} />
      <Main>
        <Hero
          coupleNames={COUPLE}
          date={WEDDING}
          location="Gut Sonnenhof, Musterstadt"
          arcLabel="Wir heiraten"
          rsvp={{ deadline: DEADLINE, status: "open" }}
        />

        <section aria-labelledby="intro" className="bg-surface-muted/60 py-20">
          <Container size="reading">
            <SectionTitle
              id="intro"
              eyebrow="Design-System"
              title="Bausteine der Hochzeitswebsite"
              subtitle="Diese Seite zeigt alle Komponenten mit Platzhalterdaten. Sie ist nur zur Abstimmung gedacht und wird vor dem Release entfernt."
            />
          </Container>
        </section>

        <PreviewSection id="farben" title="Farben">
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
            {swatches.map((s) => (
              <li key={s.name} className="flex flex-col gap-2">
                <span className={`block h-16 rounded-md border border-line ${s.cls}`} aria-hidden="true" />
                <span className="text-sm leading-tight font-semibold">{s.name}</span>
                <span className="text-xs leading-tight text-ink-muted">
                  {s.hex}
                  <br />
                  {s.note}
                </span>
              </li>
            ))}
          </ul>
        </PreviewSection>

        <PreviewSection id="typo" title="Typografie">
          <div className="grid gap-10 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
              <p className="text-sm text-ink-muted">Great Vibes – nur Namen & große Zierzeilen</p>
              <p className="font-script text-6xl text-accent">Viviane & Hannes</p>
              <p className="text-sm text-ink-muted">Cormorant Garamond – Überschriften & Datum</p>
              <Heading level={3} size="display">Der große Tag</Heading>
              <Heading level={3} size="lg">Programm & Ablauf</Heading>
              <Heading level={3} size="sm">Anfahrt und Parken</Heading>
            </div>
            <div className="flex flex-col gap-4">
              <p className="text-sm text-ink-muted">Source Sans 3 – Fließtext (18 px, Zeilenhöhe 1.65)</p>
              <p className="text-xs font-semibold tracking-[0.24em] text-ink uppercase">Einladung folgt · Dachzeile</p>
              <p className="text-lg">
                Wir freuen uns riesig, diesen besonderen Tag mit dir zu feiern. Hier findest du alle Infos
                zum Ablauf, zur Location und zur Anreise.
              </p>
              <p>
                Bitte gib uns bis zum 1. Juli Bescheid, ob du dabei bist. Bei Fragen erreichst du uns
                jederzeit – <a href="#typo" className="prose-link">schreib uns einfach</a>.
              </p>
              <p className="text-sm text-ink-muted">Kleintext (16 px) für Metadaten, z. B. „Veröffentlicht am 3. März“.</p>
            </div>
          </div>
        </PreviewSection>

        <PreviewSection id="buttons" title="Buttons">
          <div className="flex flex-wrap items-center gap-4">
            <Button>Primär</Button>
            <Button variant="secondary">Sekundär</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Löschen</Button>
            <Button loading>Speichern</Button>
            <Button disabled>Deaktiviert</Button>
            <Button size="lg" icon={<HeartIcon size={20} />}>Jetzt zusagen</Button>
            <Button href="/designsystem" variant="secondary">Als Link</Button>
          </div>
        </PreviewSection>

        <PreviewSection id="formular" title="Formularfelder">
          <form action={demoAction} className="grid gap-10 lg:grid-cols-2">
            <div className="flex flex-col gap-7">
              <Field label="Vorname" hint="So, wie er auf der Tischkarte stehen soll.">
                {({ invalid, ...p }) => <Input {...p} invalid={invalid} name="firstName" defaultValue="Viviane" />}
              </Field>
              <Field label="E-Mail" error="Bitte gib eine gültige E-Mail-Adresse ein.">
                {({ invalid, ...p }) => <Input {...p} invalid={invalid} name="email" type="email" defaultValue="viviane@" />}
              </Field>
              <Field label="Essenswunsch">
                {({ invalid, ...p }) => (
                  <Select
                    {...p}
                    invalid={invalid}
                    name="meal"
                    placeholder="Bitte wählen"
                    options={[
                      { value: "fleisch", label: "Mit Fleisch" },
                      { value: "fisch", label: "Fisch" },
                      { value: "vegetarisch", label: "Vegetarisch" },
                      { value: "vegan", label: "Vegan" },
                    ]}
                  />
                )}
              </Field>
              <Field label="Allergien oder Unverträglichkeiten" optional hint="z. B. Nüsse, Laktose, Gluten">
                {({ invalid, ...p }) => <Textarea {...p} invalid={invalid} name="allergies" rows={3} />}
              </Field>
              <div>
                <Checkbox name="kids" label="Wir bringen Kinder mit" description="Für Kinder gibt es ein eigenes Menü." />
                <Checkbox name="shuttle" label="Wir nutzen den Shuttle-Bus" defaultChecked />
              </div>
            </div>
            <div className="flex flex-col gap-8">
              <RadioGroup
                name="attending"
                legend="Bist du am 18. September dabei?"
                orientation="horizontal"
                defaultValue="yes"
                options={[
                  { value: "yes", label: "Ja, ich komme", description: "Ich freue mich!", icon: <CheckIcon size={26} /> },
                  { value: "no", label: "Leider nicht", description: "Ich feiere in Gedanken mit.", icon: <CloseIcon size={26} /> },
                ]}
              />
              <RadioGroup
                name="ceremony"
                legend="Standesamt (Freitag, 10:30 Uhr)"
                hint="Nur für den engsten Kreis."
                error="Bitte wähle eine Antwort aus."
                options={[
                  { value: "yes", label: "Ich komme" },
                  { value: "no", label: "Ich komme nicht" },
                ]}
              />
              <div className="flex flex-wrap gap-3">
                <Button type="submit">Antwort speichern</Button>
                <Button variant="ghost" type="reset">Zurücksetzen</Button>
              </div>
            </div>
          </form>
        </PreviewSection>

        <PreviewSection id="hinweise" title="Hinweise & Status">
          <div className="grid gap-4 lg:grid-cols-2">
            <Alert tone="info" title="Gut zu wissen" live="off">Du kannst deine Antwort bis zum 1. Juli jederzeit ändern.</Alert>
            <Alert tone="success" title="Gespeichert" live="off">Danke! Deine Antwort ist bei uns angekommen.</Alert>
            <Alert tone="warning" title="Frist läuft bald ab" live="off">Noch 3 Tage, um zu antworten.</Alert>
            <Alert tone="danger" title="Das hat nicht geklappt" live="off">Bitte versuche es in einem Moment noch einmal.</Alert>
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Badge>Entwurf</Badge>
            <Badge tone="accent">Neu</Badge>
            <Badge tone="success" icon={<CheckIcon size={16} />}>Zugesagt</Badge>
            <Badge tone="warning">Offen</Badge>
            <Badge tone="danger">Abgesagt</Badge>
          </div>
          <Divider variant="floral" className="my-12" />
          <Divider />
        </PreviewSection>

        <PreviewSection id="programm" title="Programm (EventCard)">
          <div className="flex flex-col gap-5">
            <EventCard
              title="Freie Trauung"
              start="2027-09-18T14:00:00+02:00"
              end="2027-09-18T15:00:00+02:00"
              location="Gut Sonnenhof"
              address={"Am Sonnenhof 1\n12345 Musterstadt"}
              description="Im Garten unter der alten Linde. Bei Regen ziehen wir in die Scheune um."
              mapHref="https://www.openstreetmap.org/"
            />
            <EventCard
              title="Standesamt"
              start="2027-09-17T10:30:00+02:00"
              location="Rathaus Musterstadt"
              showDate
              meta={<Badge tone="accent">Engster Kreis</Badge>}
            />
          </div>
        </PreviewSection>

        <PreviewSection id="blog" title="Blog (PostCard)">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <PostCard
              title="Wie alles begann"
              href="/blog/wie-alles-begann"
              date="2026-11-02"
              author="Viviane"
              excerpt="Ein verregneter Herbsttag, ein voller Zug und ein einziger freier Platz – so haben wir uns kennengelernt."
            />
            <PostCard
              title="Die Location steht fest"
              href="/blog/location"
              date="2026-12-01"
              author="Hannes"
              excerpt="Nach vielen Besichtigungen haben wir uns verliebt: in einen alten Gutshof mit großem Garten."
            />
            <PostCard title="Tipps für Unterkünfte" href="/blog/unterkuenfte" date="2027-01-15" excerpt="Hotels und Pensionen in der Nähe." />
          </div>
        </PreviewSection>

        <PreviewSection id="fotos" title="Fotos (PhotoGrid)">
          <PhotoGrid
            label="Beispielfotos"
            photos={Array.from({ length: 8 }, (_, i) => ({
              id: String(i),
              alt: `Platzhalterfoto ${i + 1}`,
              href: "/designsystem#fotos",
              overlay: i === 2 ? <Badge tone="warning">Wartet auf Freigabe</Badge> : undefined,
            }))}
          />
          <EmptyState
            className="mt-10"
            icon={<CameraIcon size={30} />}
            title="Noch keine Fotos"
            description="Sobald die ersten Bilder hochgeladen sind, findest du sie hier."
            action={<Button variant="secondary">Fotos hochladen</Button>}
          />
        </PreviewSection>

        <PreviewSection id="laden" title="Ladezustand (Skeleton)">
          <Card>
            <VisuallyHidden>Inhalte werden geladen …</VisuallyHidden>
            <Skeleton className="mb-5 h-8 w-1/2" />
            <SkeletonText lines={3} />
          </Card>
        </PreviewSection>

        <section aria-label="Anmeldung (LoginCard)" className="border-t border-line bg-surface-muted/60 py-20">
          <Container className="flex justify-center">
            <LoginCard action={demoAction} coupleNames={COUPLE} />
          </Container>
        </section>
        <section aria-label="Anmeldung mit Fehler" className="bg-surface-muted/60 pb-20">
          <Container className="flex justify-center">
            <LoginCard
              action={demoAction}
              defaultCode="SONE-4821"
              error="Diesen Code kennen wir leider nicht. Bitte prüfe die Schreibweise."
            />
          </Container>
        </section>
      </Main>
      <SiteFooter coupleNames={COUPLE} dateLabel="18.09.2027" />
    </>
  );
}
