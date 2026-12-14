import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { Alert, Button, Container, SectionTitle } from "@/components/ui";
import { hasPermission, requireViewer } from "@/lib/dal";

export const metadata: Metadata = { title: "Fotos hochladen" };

/** Platzhalter – das Upload-Formular folgt in Phase 2b. */
export default function UploadPage() {
  return (
    <Container size="reading" className="py-12 sm:py-16">
      <SectionTitle level={1} eyebrow="Fotos" title="Fotos hochladen" />
      <Suspense fallback={<PageSkeleton size="reading" />}>
        <UploadNotice />
      </Suspense>
    </Container>
  );
}

async function UploadNotice() {
  const viewer = await requireViewer();
  const allowed = hasPermission(viewer, "upload");
  return (
    <div className="mt-10 flex flex-col items-center gap-6">
      <Alert tone={allowed ? "info" : "warning"} live="off" className="w-full">
        {allowed
          ? "Das Hochladen von Fotos ist bald möglich. Schau gern später noch einmal vorbei!"
          : "Für deine Einladung ist das Hochladen von Fotos nicht freigeschaltet."}
      </Alert>
      <Button href="/fotos" variant="secondary">
        Zurück zu den Fotos
      </Button>
    </div>
  );
}
