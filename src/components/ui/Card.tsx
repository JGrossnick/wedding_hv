import type { ElementType, ReactNode } from "react";
import { cn } from "./cn";

type CardProps = {
  children: ReactNode;
  as?: ElementType;
  /** Innenabstand: `none` z. B. für Karten mit randlosem Bild. */
  padding?: "none" | "md" | "lg";
  /** `muted` = leicht abgesetzte Fläche ohne Schatten. */
  tone?: "default" | "muted";
  className?: string;
  id?: string;
};

/** Ruhige Fläche mit feiner Linie und sehr dezentem Schatten. */
export function Card({ children, as: Tag = "div", padding = "md", tone = "default", className, id }: CardProps) {
  return (
    <Tag
      id={id}
      className={cn(
        "rounded-xl border",
        tone === "default" ? "border-line bg-surface shadow-card" : "border-transparent bg-surface-muted",
        padding === "md" && "p-6 sm:p-8",
        padding === "lg" && "px-6 py-9 sm:p-12",
        padding === "none" && "overflow-hidden",
        className,
      )}
    >
      {children}
    </Tag>
  );
}
