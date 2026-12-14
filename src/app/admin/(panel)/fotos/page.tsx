import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ConfirmAction } from "@/components/forms";
import { formatDateShort } from "@/components/site/format";
import {
  Alert,
  Badge,
  Button,
  CameraIcon,
  Card,
  CheckIcon,
  CloseIcon,
  EmptyState,
  HeartIcon,
  SkeletonText,
  TrashIcon,
  cn,
} from "@/components/ui";
import { db } from "@/db/client";
import { PHOTO_STATUSES, type PhotoStatus } from "@/db/schema";
import { loadSettingsFresh } from "@/lib/content";
import { requireAdmin } from "@/lib/dal";
import { countPhotosByStatus, listPhotosForAdmin, usedPhotoBytes } from "@/lib/uploads/service";
import { deletePhotoAdminAction, reviewPhotoAction, setHeroPhotoAction, updatePhotoMetaAction } from "./actions";
import { PhotoMetaForm } from "./PhotoMetaForm";

export const metadata: Metadata = { title: "Fotos" };

const STATUS_LABEL: Record<PhotoStatus, string> = {
  ausstehend: "Wartet auf Freigabe",
  freigegeben: "Freigegeben",
  abgelehnt: "Abgelehnt",
};
const TAB_LABEL: Record<PhotoStatus | "alle", string> = {
  ausstehend: "Ausstehend",
  freigegeben: "Freigegeben",
  abgelehnt: "Abgelehnt",
  alle: "Alle",
};

const mb = (bytes: number) => `${(bytes / 1_000_000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;

export default function AdminPhotosPage({ searchParams }: PageProps<"/admin/fotos">) {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Galerie"
        title="Fotos"
        description="Fotos von Gästen erscheinen erst nach deiner Freigabe. Eigene Uploads sind sofort sichtbar."
        actions={
          <Button href="/fotos/hochladen" icon={<CameraIcon size={20} />}>
            Fotos hochladen
          </Button>
        }
      />
      <Suspense fallback={<SkeletonText lines={8} />}>
        <PhotoAdmin searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PhotoAdmin({ searchParams }: { searchParams: PageProps<"/admin/fotos">["searchParams"] }) {
  await requireAdmin();
  const [sp, counts, used, settings] = await Promise.all([searchParams, countPhotosByStatus(db), usedPhotoBytes(db), loadSettingsFresh()]);
  const requested = typeof sp.status === "string" ? sp.status : "";
  const tab: PhotoStatus | "alle" = (PHOTO_STATUSES as readonly string[]).includes(requested)
    ? (requested as PhotoStatus)
    : requested === "alle" || counts.ausstehend === 0
      ? "alle"
      : "ausstehend";
  const items = await listPhotosForAdmin(db, tab === "alle" ? undefined : tab);
  const limit = settings.photo_storage_limit_bytes;
  const percent = Math.min(100, Math.round((used / limit) * 100));
  const heroId = settings.hero_photo_id;
  const total = counts.ausstehend + counts.freigegeben + counts.abgelehnt;

  return (
    <div className="flex flex-col gap-8">
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-base font-semibold text-ink">Speicherplatz</p>
          <p className="text-base text-ink-muted">
            {mb(used)} von {mb(limit)} belegt ({percent} %)
          </p>
        </div>
        <progress
          max={100}
          value={percent}
          aria-label={`Speicherplatz: ${percent} Prozent belegt`}
          className={cn("h-3 w-full overflow-hidden rounded-full", percent >= 90 ? "accent-danger" : "accent-accent")}
        />
        {percent >= 90 ? (
          <Alert tone="warning" live="off">
            Der Speicher ist fast voll. Neue Uploads werden abgelehnt, sobald die Grenze erreicht ist. Lösche abgelehnte oder doppelte Fotos.
          </Alert>
        ) : null}
      </Card>

      <nav aria-label="Fotos filtern" className="flex flex-wrap gap-2">
        {(["ausstehend", "freigegeben", "abgelehnt", "alle"] as const).map((s) => (
          <Link
            key={s}
            href={`/admin/fotos?status=${s}`}
            aria-current={tab === s ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full border px-5 text-base font-semibold",
              tab === s ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface text-ink hover:border-accent hover:text-accent",
            )}
          >
            {TAB_LABEL[s]} ({s === "alle" ? total : counts[s]})
          </Link>
        ))}
      </nav>

      {tab === "ausstehend" && items.length > 1 ? (
        <form action={reviewPhotoAction}>
          <input type="hidden" name="all" value="pending" />
          <input type="hidden" name="status" value="freigegeben" />
          <Button type="submit" variant="secondary" icon={<CheckIcon size={20} />}>
            Alle {items.length} freigeben
          </Button>
        </form>
      ) : null}

      {items.length === 0 ? (
        <EmptyState icon={<CameraIcon size={32} />} title="Keine Fotos" description={tab === "ausstehend" ? "Nichts zu prüfen – alles erledigt!" : "In dieser Ansicht gibt es noch keine Fotos."} />
      ) : (
        <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {items.map((p) => (
            <li key={p.id}>
              <Card padding="none" className="flex h-full flex-col">
                <a href={`/api/fotos/${p.id}`} className="block bg-surface-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element -- geschützte Route */}
                  <img src={`/api/fotos/${p.id}/thumb`} alt={p.caption ?? `Foto ${p.id}`} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                </a>
                <div className="flex flex-1 flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={p.status === "freigegeben" ? "success" : p.status === "ausstehend" ? "warning" : "danger"}>
                      {STATUS_LABEL[p.status]}
                    </Badge>
                    {heroId === p.id ? (
                      <Badge tone="accent" icon={<HeartIcon size={14} />}>
                        Paarfoto
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-sm text-ink-muted">
                    Foto {p.id} · von {p.uploader} · {formatDateShort(p.createdAt)} · {mb(p.bytes)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {p.status !== "freigegeben" ? (
                      <form action={reviewPhotoAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="status" value="freigegeben" />
                        <Button type="submit" icon={<CheckIcon size={20} />}>
                          Freigeben<span className="sr-only">: Foto {p.id}</span>
                        </Button>
                      </form>
                    ) : null}
                    {p.status !== "abgelehnt" ? (
                      <form action={reviewPhotoAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="status" value="abgelehnt" />
                        <Button type="submit" variant="secondary" icon={<CloseIcon size={20} />}>
                          Ablehnen<span className="sr-only">: Foto {p.id}</span>
                        </Button>
                      </form>
                    ) : null}
                    {p.status === "freigegeben" ? (
                      <form action={setHeroPhotoAction}>
                        <input type="hidden" name="id" value={heroId === p.id ? 0 : p.id} />
                        <Button type="submit" variant="ghost" icon={<HeartIcon size={20} />}>
                          {heroId === p.id ? "Nicht mehr als Paarfoto" : "Als Paarfoto"}
                          <span className="sr-only"> (Foto {p.id})</span>
                        </Button>
                      </form>
                    ) : null}
                  </div>
                  <details className="rounded-md border border-line">
                    <summary className="flex min-h-11 cursor-pointer items-center px-3 font-semibold text-accent">
                      Beschriftung<span className="sr-only">: Foto {p.id}</span>
                    </summary>
                    <div className="border-t border-line p-3">
                      <PhotoMetaForm action={updatePhotoMetaAction} id={p.id} caption={p.caption ?? ""} album={p.album ?? ""} />
                    </div>
                  </details>
                  <ConfirmAction
                    className="mt-auto"
                    action={deletePhotoAdminAction}
                    fields={{ id: p.id }}
                    label={
                      <>
                        Löschen<span className="sr-only">: Foto {p.id}</span>
                      </>
                    }
                    icon={<TrashIcon size={20} />}
                    variant="ghost"
                    title={`Foto ${p.id} löschen?`}
                    description="Das Foto wird endgültig gelöscht – auch die Datei im Speicher."
                    confirmLabel="Endgültig löschen"
                  />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
