import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { ClockIcon, MapPinIcon } from "@/components/ui/icons";
import { formatDateLong, formatTime, toIso, type DateInput } from "./format";

export type EventCardProps = {
  title: string;
  start: DateInput;
  end?: DateInput;
  /** Name des Ortes, z. B. „Standesamt Musterstadt“. */
  location?: string;
  /** Adresse (mehrzeilig erlaubt). */
  address?: string;
  description?: ReactNode;
  /** Link zur Karte/Anfahrt (wird in neuem Tab geöffnet). */
  mapHref?: string;
  /** Datum mit anzeigen (bei mehrtägigem Programm). */
  showDate?: boolean;
  /** Zusatz, z. B. `<Badge>Nur engster Kreis</Badge>`. */
  meta?: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
};

/** Programmpunkt mit Uhrzeit, Ort und Beschreibung (z. B. für „Ablauf“). */
export function EventCard({
  title,
  start,
  end,
  location,
  address,
  description,
  mapHref,
  showDate = false,
  meta,
  headingLevel = 3,
  className,
}: EventCardProps) {
  const H = `h${headingLevel}` as const;
  return (
    <article className={cn("grid gap-x-8 gap-y-3 rounded-xl border border-line bg-surface p-6 shadow-card sm:grid-cols-[7.5rem_1fr] sm:p-8", className)}>
      <div className="flex items-baseline gap-2 sm:flex-col sm:gap-1 sm:border-r sm:border-line sm:pr-6">
        <time dateTime={toIso(start)} className="font-serif text-4xl leading-none text-accent lining-nums">
          {formatTime(start)}
        </time>
        <span className="text-sm font-semibold tracking-[0.18em] text-ink-muted uppercase">Uhr</span>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <H className="font-serif text-2xl font-medium text-ink sm:text-3xl">{title}</H>
          {meta}
        </div>
        <ul className="flex flex-col gap-1.5 text-base text-ink-muted">
          {showDate || end ? (
            <li className="flex items-start gap-2">
              <ClockIcon size={20} className="mt-1 shrink-0 text-accent" />
              <span>
                {showDate ? `${formatDateLong(start)}, ` : null}
                {formatTime(start)} Uhr
                {end ? (
                  <>
                    {" "}bis <time dateTime={toIso(end)}>{formatTime(end)} Uhr</time>
                  </>
                ) : null}
              </span>
            </li>
          ) : null}
          {location || address ? (
            <li className="flex items-start gap-2">
              <MapPinIcon size={20} className="mt-1 shrink-0 text-accent" />
              <span className="whitespace-pre-line">
                {location ? <span className="font-semibold text-ink">{location}</span> : null}
                {location && address ? "\n" : null}
                {address}
              </span>
            </li>
          ) : null}
        </ul>
        {description ? <div className="text-base text-ink">{description}</div> : null}
        {mapHref ? (
          <a href={mapHref} target="_blank" rel="noopener noreferrer" className="prose-link inline-flex min-h-11 items-center self-start font-semibold">
            Route planen<span className="sr-only"> (öffnet in neuem Tab)</span>
          </a>
        ) : null}
      </div>
    </article>
  );
}
