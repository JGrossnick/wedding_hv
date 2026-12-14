import type { ReactNode } from "react";
import { cn } from "./cn";

type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Dekoratives Icon (z. B. `<CameraIcon size={32} />`). */
  icon?: ReactNode;
  /** Handlungsaufforderung, z. B. ein Button. */
  action?: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
};

/** Freundlicher Hinweis, wenn (noch) keine Inhalte vorhanden sind. */
export function EmptyState({ title, description, icon, action, headingLevel = 2, className }: EmptyStateProps) {
  const H = `h${headingLevel}` as const;
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border border-dashed border-line-strong/60 px-6 py-12 text-center",
        className,
      )}
    >
      {icon ? (
        <span aria-hidden="true" className="mb-1 flex size-16 items-center justify-center rounded-full bg-accent-soft text-accent">
          {icon}
        </span>
      ) : null}
      <H className="font-serif text-2xl text-ink">{title}</H>
      {description ? <p className="max-w-md text-base text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
