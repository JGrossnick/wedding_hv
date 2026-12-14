import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ConfirmAction } from "@/components/forms";
import { formatDateShort, formatTime } from "@/components/site/format";
import { ArrowDownIcon, ArrowUpIcon, Badge, Card, EmptyState, Heading, ListIcon, SkeletonText, TrashIcon } from "@/components/ui";
import { db } from "@/db/client";
import { listEvents } from "@/lib/admin/events";
import { isoToZonedLocal } from "@/lib/datetime";
import { requireAdmin } from "@/lib/dal";
import { createEventAction, deleteEventAction, moveEventAction, updateEventAction } from "./actions";
import { EventForm } from "./EventForm";

export const metadata: Metadata = { title: "Programm" };

export default function ProgramPage() {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Ablauf"
        title="Programm"
        description="Programmpunkte erscheinen bei eingeladenen Gästen auf der Startseite und – falls aktiviert – im Zusageformular."
      />
      <Suspense fallback={<SkeletonText lines={8} />}>
        <EventList />
      </Suspense>
    </div>
  );
}

const moveButton =
  "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-surface text-ink hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40";

async function EventList() {
  await requireAdmin();
  const events = await listEvents(db);
  return (
    <div className="flex max-w-reading flex-col gap-10">
      {events.length === 0 ? (
        <EmptyState icon={<ListIcon size={32} />} title="Noch keine Programmpunkte" description="Lege unten den ersten Programmpunkt an." />
      ) : (
        <ol className="flex flex-col gap-4">
          {events.map((e, i) => (
            <li key={e.id}>
              <Card className="flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm text-ink-muted">
                      {formatDateShort(e.startsAt)}, {formatTime(e.startsAt)} Uhr
                    </p>
                    <Heading level={2} size="sm">
                      {e.title}
                    </Heading>
                    <div className="mt-2">
                      {e.rsvpEnabled ? <Badge tone="accent">mit Zusage</Badge> : <Badge>nur Info</Badge>}
                    </div>
                  </div>
                  <form action={moveEventAction} className="flex gap-2">
                    <input type="hidden" name="id" value={e.id} />
                    <button type="submit" name="direction" value="up" className={moveButton} disabled={i === 0}>
                      <ArrowUpIcon size={20} />
                      <span className="sr-only">„{e.title}“ nach oben</span>
                    </button>
                    <button type="submit" name="direction" value="down" className={moveButton} disabled={i === events.length - 1}>
                      <ArrowDownIcon size={20} />
                      <span className="sr-only">„{e.title}“ nach unten</span>
                    </button>
                  </form>
                </div>
                <details className="group rounded-md border border-line">
                  <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold text-accent">
                    Bearbeiten<span className="sr-only">: {e.title}</span>
                  </summary>
                  <div className="flex flex-col gap-6 border-t border-line p-4">
                    <EventForm
                      action={updateEventAction}
                      submitLabel="Speichern"
                      values={{
                        id: e.id,
                        title: e.title,
                        startsAt: isoToZonedLocal(e.startsAt),
                        endsAt: isoToZonedLocal(e.endsAt),
                        locationName: e.locationName ?? "",
                        address: e.address ?? "",
                        description: e.description ?? "",
                        rsvpEnabled: e.rsvpEnabled,
                      }}
                    />
                    <ConfirmAction
                      action={deleteEventAction}
                      fields={{ id: e.id }}
                      label="Programmpunkt löschen"
                      icon={<TrashIcon size={20} />}
                      variant="ghost"
                      title={`„${e.title}“ löschen?`}
                      description="Alle Einladungen und Antworten zu diesem Programmpunkt werden ebenfalls gelöscht."
                      confirmLabel="Endgültig löschen"
                    />
                  </div>
                </details>
              </Card>
            </li>
          ))}
        </ol>
      )}

      <section aria-labelledby="neuer-punkt" className="flex flex-col gap-4">
        <Heading level={2} size="md" id="neuer-punkt">
          Neuer Programmpunkt
        </Heading>
        <Card>
          <EventForm
            action={createEventAction}
            submitLabel="Programmpunkt anlegen"
            resetOnSuccess
            values={{ title: "", startsAt: "", endsAt: "", locationName: "", address: "", description: "", rsvpEnabled: true }}
          />
        </Card>
      </section>
    </div>
  );
}
