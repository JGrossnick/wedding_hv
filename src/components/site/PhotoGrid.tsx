import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { ImageIcon } from "@/components/ui/icons";

export type PhotoItem = {
  id: string;
  /** Vorschaubild (geschützte Route). Ohne `src` erscheint ein Platzhalter. */
  src?: string;
  /** Bildbeschreibung – Pflicht; bei rein dekorativen Bildern leerer String. */
  alt: string;
  /** Link zur Großansicht. */
  href?: string;
  /** Kleiner Zusatz, z. B. `<Badge tone="warning">Wartet auf Freigabe</Badge>` (Admin). */
  overlay?: ReactNode;
};

type PhotoGridProps = {
  photos: PhotoItem[];
  /** Anzeige, wenn noch keine Fotos da sind. */
  empty?: ReactNode;
  /** Zugänglicher Name der Liste, z. B. „Fotos vom Polterabend“. */
  label?: string;
  className?: string;
};

/** Responsives, quadratisches Fotoraster (2 / 3 / 4 Spalten). */
export function PhotoGrid({ photos, empty, label = "Fotos", className }: PhotoGridProps) {
  if (photos.length === 0) return <>{empty ?? null}</>;
  return (
    <ul aria-label={label} className={cn("grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4", className)}>
      {photos.map((photo) => {
        const visual = photo.src ? (
          <Image
            src={photo.src}
            alt={photo.alt}
            fill
            unoptimized
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="object-cover transition-transform duration-500 ease-gentle motion-safe:group-hover:scale-[1.04]"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-linear-to-br from-blush/45 via-surface-muted to-sage-soft text-sage-ink">
            <ImageIcon size={28} />
            {photo.alt ? <span className="sr-only">{photo.alt}</span> : null}
          </div>
        );
        return (
          <li key={photo.id} className="group relative aspect-square overflow-hidden rounded-md bg-surface-muted">
            {photo.href ? (
              <Link href={photo.href} className="absolute inset-0 rounded-md">
                {visual}
                {!photo.src && !photo.alt ? <span className="sr-only">Foto öffnen</span> : null}
              </Link>
            ) : (
              visual
            )}
            {photo.overlay ? <div className="pointer-events-none absolute top-2 left-2">{photo.overlay}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}
