import type { ReactNode } from "react";
import { cn } from "./cn";
import { AlertIcon, CheckCircleIcon, InfoIcon } from "./icons";

export type AlertTone = "info" | "success" | "warning" | "danger";

type AlertProps = {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  /**
   * Live-Region: `polite` → role="status" (Standard für info/success/warning),
   * `assertive` → role="alert" (Standard für danger), `off` → keine Ansage
   * (für Hinweise, die schon beim Laden der Seite da sind).
   */
  live?: "polite" | "assertive" | "off";
  className?: string;
  id?: string;
};

const toneClasses: Record<AlertTone, string> = {
  info: "border-blush-deep bg-accent-soft text-accent-strong",
  success: "border-success/30 bg-success-soft text-success",
  warning: "border-warning/30 bg-warning-soft text-warning",
  danger: "border-danger/30 bg-danger-soft text-danger",
};

const icons: Record<AlertTone, ReactNode> = {
  info: <InfoIcon />,
  success: <CheckCircleIcon />,
  warning: <AlertIcon />,
  danger: <AlertIcon />,
};

/** Hinweis-, Erfolgs-, Warn- oder Fehlermeldung. Farbe nie alleiniger Bedeutungsträger: immer mit Icon + Text. */
export function Alert({ tone = "info", title, children, live, className, id }: AlertProps) {
  const mode = live ?? (tone === "danger" ? "assertive" : "polite");
  const role = mode === "assertive" ? "alert" : mode === "polite" ? "status" : undefined;
  return (
    <div id={id} role={role} className={cn("flex gap-3 rounded-lg border px-5 py-4", toneClasses[tone], className)}>
      <span className="mt-0.5 shrink-0">{icons[tone]}</span>
      <div className="min-w-0 text-base">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title ? "mt-1" : undefined, "text-ink")}>{children}</div> : null}
      </div>
    </div>
  );
}
