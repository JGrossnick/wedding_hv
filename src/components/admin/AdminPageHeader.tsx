import type { ReactNode } from "react";
import { Heading } from "@/components/ui";

/** Kopf einer Admin-Seite: Dachzeile, h1, Beschreibung, optionale Aktionen rechts. */
export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">{eyebrow}</p>
        <Heading level={1} size="lg">
          {title}
        </Heading>
        {description ? <p className="mt-1 max-w-reading text-base text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-3 print:hidden">{actions}</div> : null}
    </div>
  );
}
