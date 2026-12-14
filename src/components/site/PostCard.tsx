import Image from "next/image";
import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { ImageIcon } from "@/components/ui/icons";
import { formatDateMedium, toIso, type DateInput } from "./format";

export type PostCardProps = {
  title: string;
  href: string;
  excerpt?: string;
  date: DateInput;
  author?: string;
  /**
   * Titelbild. Wird `unoptimized` geladen, weil Fotos über eine geschützte
   * Route (Sitzungsprüfung) kommen und bereits beim Upload verkleinert sind.
   */
  image?: { src: string; alt: string };
  /** Bild-Platzhalter zeigen, wenn kein Bild vorhanden ist. */
  showPlaceholder?: boolean;
  headingLevel?: 2 | 3;
  className?: string;
};

/** Vorschau eines Blogartikels; die ganze Karte ist über den Titel-Link klickbar. */
export function PostCard({
  title,
  href,
  excerpt,
  date,
  author,
  image,
  showPlaceholder = true,
  headingLevel = 2,
  className,
}: PostCardProps) {
  const H = `h${headingLevel}` as const;
  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card transition-shadow duration-300 hover:shadow-raised",
        "has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-focus",
        className,
      )}
    >
      {image || showPlaceholder ? (
        <div className="relative aspect-[3/2] overflow-hidden bg-surface-muted">
          {image ? (
            <Image
              src={image.src}
              alt={image.alt}
              fill
              unoptimized
              sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
              className="object-cover transition-transform duration-500 ease-gentle motion-safe:group-hover:scale-[1.03]"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center bg-linear-to-br from-blush/50 via-surface-muted to-sage-soft text-sage-ink">
              <ImageIcon size={32} />
            </div>
          )}
        </div>
      ) : null}
      <div className="flex flex-1 flex-col gap-3 p-6">
        <p className="text-sm text-ink-muted">
          <time dateTime={toIso(date)}>{formatDateMedium(date)}</time>
          {author ? <> · {author}</> : null}
        </p>
        <H className="font-serif text-2xl leading-snug font-medium text-ink">
          <Link href={href} className="after:absolute after:inset-0 focus-visible:outline-none group-hover:text-accent">
            {title}
          </Link>
        </H>
        {excerpt ? <p className="line-clamp-3 text-base text-ink-muted">{excerpt}</p> : null}
        <span aria-hidden="true" className="mt-auto pt-2 text-sm font-semibold tracking-[0.14em] text-accent uppercase">
          Weiterlesen
        </span>
      </div>
    </article>
  );
}
