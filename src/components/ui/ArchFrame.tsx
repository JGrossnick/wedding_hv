import { useId, type ReactNode } from "react";
import { cn } from "./cn";
import { FloralBouquet } from "./Floral";
import { ImageIcon } from "./icons";

type ArchFrameProps = {
  /** Inhalt im Bogen, z. B. `<Image fill … />`. Ohne Inhalt erscheint ein Platzhalter. */
  children?: ReactNode;
  /** Text, der im Bogen über dem Rahmen steht (wie „SAVE THE DATE“ auf der Karte). */
  arcLabel?: string;
  /** Blumen-Bouquet am unteren Rand. */
  bouquet?: boolean;
  /** Text für den Platzhalter, falls noch kein Foto da ist. */
  placeholderLabel?: string;
  className?: string;
};

/**
 * Torbogen-Rahmen (oben rund) wie auf der Einladungskarte – für das
 * Paarfoto im Hero oder Bild-Platzhalter. Die Form entsteht rein per CSS
 * (`border-radius`), das Bild füllt den Rahmen (`object-cover`).
 */
export function ArchFrame({ children, arcLabel, bouquet = true, placeholderLabel, className }: ArchFrameProps) {
  return (
    <figure className={cn("relative mx-auto w-full max-w-[19rem] sm:max-w-[22rem]", arcLabel && "pt-12 sm:pt-14", className)}>
      <div className="relative">
        {arcLabel ? <ArcLabel text={arcLabel} /> : null}
        <div className="relative aspect-[3/4] overflow-hidden rounded-t-full rounded-b-sm bg-surface-muted ring-1 ring-blush">
          {children ?? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-linear-to-b from-blush/40 via-surface-muted to-sage-soft text-sage-ink">
              <ImageIcon size={36} />
              {placeholderLabel ? <span className="px-8 text-center text-sm">{placeholderLabel}</span> : null}
            </div>
          )}
        </div>
        {bouquet ? (
          <FloralBouquet className="pointer-events-none absolute -bottom-[16%] left-1/2 h-auto w-[125%] max-w-none -translate-x-1/2" />
        ) : null}
      </div>
    </figure>
  );
}

/**
 * Bogenförmiger, weit gesperrter Versaltext um die Rundung des Rahmens
 * (SVG textPath). Koordinaten: Rahmenbreite = 100 Einheiten, der Bogen hat
 * den Mittelpunkt (50|50) und Radius 50; der Text läuft auf Radius 57.
 * Der Text ist zusätzlich als normaler Text für Screenreader vorhanden.
 */
function ArcLabel({ text }: { text: string }) {
  const pathId = `arc-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <>
      <svg
        viewBox="-20 -20 140 80"
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute top-0 -left-[20%] w-[140%] max-w-none -translate-y-1/4 overflow-visible"
      >
        <path id={pathId} d="M -7 50 A 57 57 0 0 1 107 50" fill="none" />
        <text className="fill-ink font-serif text-[5.4px] tracking-[0.5em] uppercase">
          <textPath href={`#${pathId}`} startOffset="50%" textAnchor="middle">
            {text}
          </textPath>
        </text>
      </svg>
      <span className="sr-only">{text}</span>
    </>
  );
}
