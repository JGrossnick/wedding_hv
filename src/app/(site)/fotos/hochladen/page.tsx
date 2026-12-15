import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { PhotoUploader } from "@/components/photos/PhotoUploader";
import { Alert, Button, Container, SectionTitle } from "@/components/ui";
import { loadSettingsFresh } from "@/lib/content";
import { hasPermission, requireViewer } from "@/lib/dal";

export const metadata: Metadata = { title: "Fotos hochladen" };

export default function UploadPage() {
  return (
    <Container size="reading" className="py-12 sm:py-16">
      <SectionTitle level={1} eyebrow="Fotos" title="Fotos hochladen" subtitle="Teile deine schönsten Momente mit allen Gästen." />
      <Suspense fallback={<PageSkeleton size="reading" />}>
        <Upload />
      </Suspense>
    </Container>
  );
}

async function Upload() {
  const viewer = await requireViewer();
  const allowed = hasPermission(viewer, "upload");
  const settings = await loadSettingsFresh();
  const enabled = viewer.kind === "admin" || settings.photo_uploads_enabled;
  if (!allowed || !enabled) {
    return (
      <div className="mt-10 flex flex-col items-center gap-6">
        <Alert tone="warning" live="off" className="w-full">
          {!allowed
            ? "Für deine Einladung ist das Hochladen von Fotos nicht freigeschaltet."
            : "Das Hochladen von Fotos ist gerade ausgeschaltet."}
        </Alert>
        <Button href="/fotos" variant="secondary">
          Zurück zu den Fotos
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-10 flex flex-col gap-8">
      {/* DATENSCHUTZ-ENTWURF D7 */}
      <p className="text-base text-ink-muted">
        Bitte lade nur Fotos hoch, mit denen die gezeigten Personen einverstanden sind. Aufnahmeort (GPS) und
        Kameradaten entfernen wir beim Hochladen automatisch.
      </p>
      <PhotoUploader requiresApproval={viewer.kind === "guest" && settings.photos_require_approval} />
      <div className="border-t border-line pt-6">
        <Button href="/fotos" variant="ghost">
          Zur Galerie
        </Button>
      </div>
    </div>
  );
}
