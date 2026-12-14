import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { listEvents } from "@/lib/admin/events";
import { requireAdmin } from "@/lib/dal";
import { createHouseholdAction } from "../actions";
import { HouseholdForm } from "../HouseholdForm";
import { eventOptions } from "../event-options";

export const metadata: Metadata = { title: "Neuer Haushalt" };

export default function NewHouseholdPage() {
  return (
    <div className="flex max-w-reading flex-col gap-8">
      <AdminPageHeader
        eyebrow="Gäste"
        title="Neuer Haushalt"
        description="Der persönliche Code wird beim Speichern automatisch erzeugt. Personen fügst du danach hinzu."
      />
      <Suspense fallback={<SkeletonText lines={8} />}>
        <NewForm />
      </Suspense>
    </div>
  );
}

async function NewForm() {
  await requireAdmin();
  const events = await listEvents(db);
  return (
    <HouseholdForm
      action={createHouseholdAction}
      events={eventOptions(events)}
      submitLabel="Haushalt anlegen"
      values={{
        displayName: "",
        notes: "",
        canPost: false,
        canUpload: false,
        maxCompanions: 0,
        childrenAllowed: false,
        eventIds: events.filter((e) => e.rsvpEnabled).map((e) => e.id),
      }}
    />
  );
}
