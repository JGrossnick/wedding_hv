import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { ConfirmAction } from "@/components/forms";
import { PhotoGrid } from "@/components/site";
import { Badge, Button, CameraIcon, Card, Container, EmptyState, Heading, SectionTitle, TrashIcon } from "@/components/ui";
import { db } from "@/db/client";
import { deleteOwnPhotoAction } from "@/app/actions/photos";
import { getApprovedPhotos, getSiteInfo } from "@/lib/content";
import { hasPermission, requireViewer, type GuestViewer } from "@/lib/dal";
import { listOwnPhotos } from "@/lib/uploads/service";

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
  // Nur Anzeige – die Upload-Action prüft das Recht serverseitig erneut.
  const canUpload = hasPermission(viewer, "upload") && (info.photoUploadsEnabled || viewer.kind === "admin");

  return (
    <>
      {canUpload ? (
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button href="/fotos/hochladen" icon={<CameraIcon size={20} />}>
            Fotos hochladen
          </Button>
          {viewer.kind === "admin" ? (
            <Button href="/admin/fotos" variant="secondary">
              Fotos verwalten
            </Button>
          ) : null}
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
      {viewer.kind === "guest" ? <OwnPhotos viewer={viewer} /> : null}
    </>
  );
}

const STATUS_BADGE = {
  ausstehend: <Badge tone="warning">Wartet auf Freigabe</Badge>,
  freigegeben: <Badge tone="success">Freigegeben</Badge>,
  abgelehnt: <Badge tone="danger">Nicht freigegeben</Badge>,
} as const;

/** Eigene Uploads (inkl. ausstehender) – Gäste dürfen sie jederzeit löschen. */
async function OwnPhotos({ viewer }: { viewer: GuestViewer }) {
  const own = await listOwnPhotos(db, viewer.householdId);
  if (own.length === 0) return null;
  return (
    <section aria-labelledby="eigene-fotos" className="mt-16 border-t border-line pt-10">
      <Heading level={2} size="md" id="eigene-fotos">
        Deine Fotos
      </Heading>
      <p className="mt-2 text-base text-ink-muted">Du kannst deine Fotos jederzeit wieder löschen.</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {own.map((p) => (
          <li key={p.id}>
            <Card padding="none" className="flex h-full flex-col">
              {/* eslint-disable-next-line @next/next/no-img-element -- geschützte Route */}
              <img src={`/api/fotos/${p.id}/thumb`} alt={p.caption ?? "Dein Foto"} className="aspect-[4/3] w-full object-cover" loading="lazy" />
              <div className="flex flex-1 flex-col gap-3 p-4">
                <div>{STATUS_BADGE[p.status]}</div>
                {p.caption ? <p className="text-base text-ink">{p.caption}</p> : null}
                <ConfirmAction
                  className="mt-auto"
                  action={deleteOwnPhotoAction}
                  fields={{ id: p.id }}
                  label={
                    <>
                      Löschen<span className="sr-only">: {p.caption ?? `Foto ${p.id}`}</span>
                    </>
                  }
                  icon={<TrashIcon size={20} />}
                  variant="ghost"
                  title="Foto löschen?"
                  description="Das Foto wird endgültig gelöscht – auch aus der Galerie."
                  confirmLabel="Ja, löschen"
                />
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
