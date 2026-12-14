import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Heading, SkeletonText } from "@/components/ui";
import { requireAdmin } from "@/lib/dal";

export const metadata: Metadata = { title: "Verwaltung" };

/** Platzhalter – das Dashboard (Statistiken, Export) folgt in Phase 2b. */
export default function AdminHomePage() {
  return (
    <Suspense fallback={<SkeletonText lines={4} />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const admin = await requireAdmin();
  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">Übersicht</p>
        <Heading level={1} size="lg">
          Hallo {admin.displayName}!
        </Heading>
      </div>
      <Card>
        <p className="text-base text-ink">
          Hier entsteht die Übersicht mit Zusagen, Essenswünschen und offenen Antworten. Die einzelnen Bereiche
          findest du links im Menü, sobald sie fertig sind.
        </p>
      </Card>
    </div>
  );
}
