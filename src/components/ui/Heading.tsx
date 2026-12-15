import type { ReactNode } from "react";
import { cn } from "./cn";
import { FloralSprig } from "./Floral";

type Level = 1 | 2 | 3 | 4;
type Size = "sm" | "md" | "lg" | "xl" | "display";

const sizeClasses: Record<Size, string> = {
  sm: "text-xl sm:text-2xl", // ≥ 24 px – kleinste Stufe für die Serifenschrift
  md: "text-2xl sm:text-3xl",
  lg: "text-3xl sm:text-4xl",
  xl: "text-4xl sm:text-5xl",
  display: "text-5xl sm:text-6xl",
};

const defaultSize: Record<Level, Size> = { 1: "xl", 2: "lg", 3: "md", 4: "sm" };

type HeadingProps = {
  /** Semantische Ebene (h1–h4). Pro Seite genau ein h1. */
  level?: Level;
  /** Optische Größe, unabhängig von der Ebene. */
  size?: Size;
  children: ReactNode;
  className?: string;
  id?: string;
};

/** Überschrift in der Serifenschrift. */
export function Heading({ level = 2, size, children, className, id }: HeadingProps) {
  const Tag = `h${level}` as const;
  return (
    <Tag id={id} className={cn("font-serif font-medium text-ink break-words hyphens-auto", sizeClasses[size ?? defaultSize[level]], className)}>
      {children}
    </Tag>
  );
}

type SectionTitleProps = {
  title: ReactNode;
  /** Kleine Zeile über dem Titel, z. B. „Der große Tag“. */
  eyebrow?: ReactNode;
  /** Einleitungssatz unter dem Titel. */
  subtitle?: ReactNode;
  level?: Level;
  size?: Size;
  align?: "center" | "left";
  /** Dekorativer Blüten-Zweig unter dem Titel. */
  ornament?: boolean;
  id?: string;
  className?: string;
};

/** Abschnittsüberschrift mit optionaler Dachzeile, Ornament und Einleitung. */
export function SectionTitle({
  title,
  eyebrow,
  subtitle,
  level = 2,
  size,
  align = "center",
  ornament = true,
  id,
  className,
}: SectionTitleProps) {
  const centered = align === "center";
  return (
    <header className={cn("flex flex-col gap-3", centered ? "items-center text-center" : "items-start", className)}>
      {eyebrow ? (
        <p className="text-xs font-semibold tracking-[0.22em] text-accent uppercase">{eyebrow}</p>
      ) : null}
      <Heading level={level} size={size} id={id}>
        {title}
      </Heading>
      {ornament ? <FloralSprig className="mt-1 w-28" /> : null}
      {subtitle ? (
        <p className={cn("max-w-reading text-lg text-ink-muted", centered && "mx-auto")}>{subtitle}</p>
      ) : null}
    </header>
  );
}
