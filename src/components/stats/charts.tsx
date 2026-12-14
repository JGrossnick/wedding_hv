/**
 * Barrierefreie Mini-Diagramme in reinem HTML/CSS (kein Chart-Paket):
 * Jedes Diagramm ist eine echte Tabelle bzw. trägt seinen Wert als Text – Balken sind nur
 * Dekoration (`aria-hidden`). Farben ausschließlich aus den Tokens in globals.css.
 */
import type { ReactNode } from "react";
import { cn } from "@/components/ui";

export type BarDatum = { label: string; value: number; detail?: string };

const pct = (value: number, max: number) => (max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0);

/** Horizontales Balkendiagramm als Tabelle (Beschriftung | Balken + Zahl). */
export function BarTable({
  caption,
  data,
  valueHeader = "Anzahl",
  labelHeader = "Angabe",
  emptyText = "Noch keine Angaben.",
  captionVisible = false,
}: {
  caption: ReactNode;
  data: readonly BarDatum[];
  valueHeader?: string;
  labelHeader?: string;
  emptyText?: string;
  captionVisible?: boolean;
}) {
  const max = Math.max(0, ...data.map((d) => d.value));
  return (
    <table className="w-full border-collapse text-left">
      <caption className={cn(captionVisible ? "mb-3 text-left text-base font-semibold text-ink" : "sr-only")}>
        {caption}
      </caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">{labelHeader}</th>
          <th scope="col">{valueHeader}</th>
        </tr>
      </thead>
      <tbody>
        {data.length === 0 ? (
          <tr>
            <td colSpan={2} className="py-2 text-ink-muted">
              {emptyText}
            </td>
          </tr>
        ) : (
          data.map((d) => (
            <tr key={d.label} className="align-middle">
              <th scope="row" className="w-36 py-1.5 pr-3 text-base font-normal text-ink sm:w-44">
                {d.label}
              </th>
              <td className="py-1.5">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="h-4 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-muted">
                    <span
                      className="block h-full rounded-full bg-accent"
                      style={{ width: `${pct(d.value, max)}%` }}
                    />
                  </span>
                  <span className="w-10 shrink-0 text-right font-semibold text-ink tabular-nums">{d.value}</span>
                </div>
                {d.detail ? <span className="text-sm text-ink-muted">{d.detail}</span> : null}
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

/**
 * Fortschritts-/Füllstandsanzeige. Der Text (`label`) ist die Information; der Balken ist Deko.
 * `tone` wechselt nur die Balkenfarbe – Warnungen immer zusätzlich als Text/Alert.
 */
export function Meter({
  value,
  max,
  label,
  tone = "accent",
}: {
  value: number;
  max: number;
  label: ReactNode;
  tone?: "accent" | "success" | "warning" | "danger";
}) {
  const bar = { accent: "bg-accent", success: "bg-success", warning: "bg-warning", danger: "bg-danger" }[tone];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base text-ink">{label}</p>
      <span aria-hidden="true" className="block h-4 w-full overflow-hidden rounded-full bg-surface-muted">
        <span className={cn("block h-full rounded-full", bar)} style={{ width: `${pct(value, max)}%` }} />
      </span>
    </div>
  );
}
