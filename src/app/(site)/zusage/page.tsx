import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { RsvpSummary } from "@/components/content/RsvpSummary";
import { formatDateMedium, toIso } from "@/components/site";
import { Alert, Button, Card, Container, EmptyState, Heading, HeartIcon, SectionTitle } from "@/components/ui";
import { db } from "@/db/client";
import { getSiteInfo } from "@/lib/content";
import { requireViewer } from "@/lib/dal";
import { isAfterDeadline } from "@/lib/rsvp/rules";
import { loadRsvpView, summarizeRsvp } from "@/lib/rsvp/store";
import { RsvpForm } from "./RsvpForm";

export const metadata: Metadata = { title: "Zusage" };

export default function ZusagePage() {
  return (
    <Container size="reading" className="py-12 sm:py-16">
      <SectionTitle level={1} eyebrow="Zusage" title="Bist du dabei?" />
      <Suspense fallback={<PageSkeleton size="reading" />}>
        <RsvpContent />
      </Suspense>
    </Container>
  );
}

async function RsvpContent() {
  const viewer = await requireViewer();
  if (viewer.kind === "admin") {
    return (
      <div className="mt-10 flex flex-col items-center gap-6">
        <Alert tone="info" live="off" className="w-full">
          Du bist als Admin angemeldet und hast keine eigene Zusage. Alle Antworten findest du in der Verwaltung.
        </Alert>
        <Button href="/admin">Zur Verwaltung</Button>
      </div>
    );
  }

  // Zusagen/Allergien: immer frisch, nie gecacht (Gesundheitsdaten).
  const [info, view] = await Promise.all([getSiteInfo(), loadRsvpView(db, viewer.householdId)]);
  if (!view || view.events.length === 0 || view.guests.length === 0) {
    return (
      <EmptyState
        className="mt-10"
        icon={<HeartIcon size={32} />}
        title="Keine Zusage nötig"
        description="Für deine Einladung gibt es gerade nichts zu beantworten. Bei Fragen melde dich gern beim Brautpaar."
      />
    );
  }

  const deadline = info.rsvpDeadline;
  // Logik-Regel 3: nach der Frist nur noch lesen (die Action lehnt ebenfalls ab).
  if (isAfterDeadline(new Date(deadline), new Date())) {
    return (
      <div className="mt-10 flex flex-col gap-8">
        <Alert tone="warning" live="off" title="Die Frist für Antworten ist abgelaufen">
          Bitte melde dich direkt beim Brautpaar, wenn sich etwas geändert hat:{" "}
          <a className="prose-link" href={`mailto:${info.contactEmail}`}>
            {info.contactEmail}
          </a>
        </Alert>
        <Card>
          <Heading level={2} size="sm">
            {view.submittedAt ? "Eure Antwort" : "Ihr habt nicht geantwortet"}
          </Heading>
          <RsvpSummary className="mt-4 flex flex-col divide-y divide-line" items={summarizeRsvp(view)} />
          {view.message ? (
            <p className="mt-6 border-t border-line pt-4 whitespace-pre-line text-ink-muted">{view.message}</p>
          ) : null}
        </Card>
        <OwnDataLink />
      </div>
    );
  }

  return (
    <div className="mt-10 flex flex-col gap-8">
      <p className="text-center text-lg text-ink-muted">
        Bitte antworte bis zum{" "}
        <time dateTime={toIso(deadline)} className="font-semibold text-ink">
          {formatDateMedium(deadline)}
        </time>
        . {view.submittedAt ? "Danke, ihr habt schon geantwortet – Änderungen sind bis dahin jederzeit möglich." : null}
      </p>
      <RsvpForm view={view} />
      <OwnDataLink />
    </div>
  );
}

/** Selbstauskunft (DATENSCHUTZ-ENTWURF D3) – normaler Link, kein Prefetch. */
function OwnDataLink() {
  return (
    <p className="text-center text-base text-ink-muted">
      <a className="prose-link inline-flex min-h-11 items-center" href="/api/meine-daten" download>
        Meine gespeicherten Daten herunterladen (JSON)
      </a>
    </p>
  );
}
