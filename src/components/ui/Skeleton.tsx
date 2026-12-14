import { cn } from "./cn";

type SkeletonProps = { className?: string };

/**
 * Lade-Platzhalter (z. B. als Suspense-Fallback). Rein dekorativ;
 * den Ladezustand für Screenreader separat melden (z. B. `<VisuallyHidden>Lädt …</VisuallyHidden>`).
 * Pulsiert nur ohne `prefers-reduced-motion`.
 */
export function Skeleton({ className }: SkeletonProps) {
  return <div aria-hidden="true" className={cn("rounded-md bg-surface-muted motion-safe:animate-pulse", className)} />;
}

/** Mehrere Textzeilen als Platzhalter; letzte Zeile kürzer. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col gap-3", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-4", i === lines - 1 ? "w-3/5" : "w-full")} />
      ))}
    </div>
  );
}
