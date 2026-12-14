import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RsvpForm } from "@/app/(site)/zusage/RsvpForm";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ConfirmAction } from "@/components/forms";
import { Alert, Button, Card, Heading, QrIcon, SkeletonText, TrashIcon } from "@/components/ui";
import { db } from "@/db/client";
import { listEvents } from "@/lib/admin/events";
import { loadHouseholdDetail } from "@/lib/admin/households";
import { parseId } from "@/lib/admin/ids";
import { requireAdmin } from "@/lib/dal";
import { loadRsvpView } from "@/lib/rsvp/store";
import {
  addGuestAction,
  adminSaveRsvp,
  deleteGuestAction,
  deleteHouseholdAction,
  updateGuestAction,
  updateHouseholdAction,
} from "../actions";
import { eventOptions } from "../event-options";
import { GuestForms } from "../GuestForms";
import { HouseholdForm } from "../HouseholdForm";

export const metadata: Metadata = { title: "Haushalt bearbeiten" };

export default function HouseholdPage({ params, searchParams }: PageProps<"/admin/gaeste/[id]">) {
  return (
    <Suspense fallback={<SkeletonText lines={10} />}>
      <HouseholdDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function HouseholdDetail({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/gaeste/[id]">["params"];
  searchParams: PageProps<"/admin/gaeste/[id]">["searchParams"];
}) {
  await requireAdmin();
  const id = parseId((await params).id);
  if (!id) notFound();
  const [household, events, view, sp] = await Promise.all([
    loadHouseholdDetail(db, id),
    listEvents(db),
    loadRsvpView(db, id),
    searchParams,
  ]);
  if (!household) notFound();

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <p>
          <Link href="/admin/gaeste" className="prose-link inline-flex min-h-11 items-center">
            ← Alle Gäste
          </Link>
        </p>
        <AdminPageHeader eyebrow="Haushalt" title={household.displayName} />
      </div>

      {sp.neu ? (
        <Alert tone="success" title="Der Haushalt ist angelegt.">
          Füge jetzt die Personen hinzu. Den Code und QR-Code für die Einladung findest du unten bzw. unter „Codes &amp; QR“.
        </Alert>
      ) : null}

      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold tracking-[0.16em] text-ink-muted uppercase">Persönlicher Code</p>
          <p className="font-mono text-3xl font-semibold tracking-wider text-accent" data-testid="household-code">
            {household.code ?? "– nicht lesbar –"}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button href={`/admin/codes/druck?ids=${household.id}`} variant="secondary" icon={<QrIcon size={20} />}>
            QR-Karte drucken
          </Button>
          <Button href="/admin/codes" variant="ghost">
            Code neu erzeugen …
          </Button>
        </div>
      </Card>

      <section aria-labelledby="stammdaten" className="flex max-w-reading flex-col gap-4">
        <Heading level={2} size="md" id="stammdaten">
          Einladung
        </Heading>
        <HouseholdForm
          key={household.version}
          action={updateHouseholdAction}
          events={eventOptions(events)}
          submitLabel="Änderungen speichern"
          values={{
            id: household.id,
            version: household.version,
            displayName: household.displayName,
            notes: household.notes ?? "",
            canPost: household.canPost,
            canUpload: household.canUpload,
            maxCompanions: household.maxCompanions,
            childrenAllowed: household.childrenAllowed,
            eventIds: household.eventIds,
          }}
        />
      </section>

      <section aria-labelledby="personen" className="flex max-w-reading flex-col gap-4">
        <Heading level={2} size="md" id="personen">
          Personen
        </Heading>
        <GuestForms
          householdId={household.id}
          guests={household.guests}
          actions={{ add: addGuestAction, update: updateGuestAction, remove: deleteGuestAction }}
        />
      </section>

      <section aria-labelledby="zusage" className="flex max-w-reading flex-col gap-4">
        <Heading level={2} size="md" id="zusage">
          Zusage stellvertretend bearbeiten
        </Heading>
        <p className="text-base text-ink-muted">
          Es gelten dieselben Regeln wie für Gäste – nur die Frist gilt für Admins nicht.
        </p>
        {view && view.events.length > 0 && view.guests.length > 0 ? (
          <RsvpForm
            view={view}
            action={adminSaveRsvp.bind(null, household.id)}
            note="Die Änderung wird im Namen des Haushalts gespeichert."
          />
        ) : (
          <Alert tone="info" live="off">
            Für eine Zusage braucht der Haushalt mindestens eine Person und eine Einladung zu einem Programmpunkt mit Zusage.
          </Alert>
        )}
      </section>

      <section aria-labelledby="loeschen" className="flex max-w-reading flex-col gap-4 border-t border-line pt-8">
        <Heading level={2} size="sm" id="loeschen">
          Haushalt löschen
        </Heading>
        <p className="text-base text-ink-muted">
          Löscht den Haushalt mit allen Personen, Antworten und Anmeldungen. Blogbeiträge und Fotos bleiben erhalten.
        </p>
        <ConfirmAction
          action={deleteHouseholdAction}
          fields={{ id: household.id }}
          label="Haushalt löschen"
          icon={<TrashIcon size={20} />}
          variant="danger"
          title={`„${household.displayName}“ löschen?`}
          description="Das kann nicht rückgängig gemacht werden. Der Code funktioniert danach nicht mehr."
          confirmLabel="Endgültig löschen"
        />
      </section>
    </div>
  );
}
