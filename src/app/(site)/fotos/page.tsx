import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { PhotoGrid } from "@/components/site";
import { Button, CameraIcon, Container, EmptyState, SectionTitle } from "@/components/ui";
import { getApprovedPhotos, getSiteInfo } from "@/lib/content";
import { hasPermission, requireViewer } from "@/lib/dal";

export const metadata: Metadata = { title: "Fotos" };

export default function FotosPage() {
  return (
    <Container className="py-12 sm:py-16">
      <SectionTitle level={1} eyebrow="Erinnerungen" title="Fotos" />
      <Suspense fallback={<PageSkeleton />}>
        <Photos />
      </Suspense>
    </Container>
  );
}

async function Photos() {
  const viewer = await requireViewer();
  const [photos, info] = await Promise.all([getApprovedPhotos(), getSiteInfo()]);
  // Nur Anzeige – das Recht prüft die Upload-Action in Phase 2b erneut serverseitig.
  const canUpload = hasPermission(viewer, "upload") && info.photoUploadsEnabled;

  return (
    <>
      {canUpload ? (
        <div className="mt-8 flex justify-center">
          <Button href="/fotos/hochladen" icon={<CameraIcon size={20} />}>
            Fotos hochladen
          </Button>
        </div>
      ) : null}
      <PhotoGrid
        className="mt-10"
        label="Freigegebene Fotos"
        photos={photos.map((p) => ({
          id: String(p.id),
          src: `/api/fotos/${p.id}/thumb`,
          alt: p.caption ?? "Foto von der Hochzeit",
          href: `/api/fotos/${p.id}`,
        }))}
        empty={
          <EmptyState
            className="mt-10"
            icon={<CameraIcon size={32} />}
            title="Noch keine Fotos"
            description="Nach der Hochzeit findest du hier die schönsten Momente."
          />
        }
      />
    </>
  );
}
