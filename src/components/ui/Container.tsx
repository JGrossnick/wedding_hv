import type { ElementType, ReactNode } from "react";
import { cn } from "./cn";

type ContainerProps = {
  children: ReactNode;
  /** `reading` ≈ 42rem (Lesetext, Formulare), `page` ≈ 72rem (Standard), `full` ohne Begrenzung. */
  size?: "reading" | "page" | "full";
  as?: ElementType;
  className?: string;
};

/** Zentrierter Inhaltsbereich mit seitlichem Innenabstand. */
export function Container({ children, size = "page", as: Tag = "div", className }: ContainerProps) {
  return (
    <Tag
      className={cn(
        "mx-auto w-full px-5 sm:px-8",
        size === "reading" && "max-w-reading",
        size === "page" && "max-w-page",
        className,
      )}
    >
      {children}
    </Tag>
  );
}
