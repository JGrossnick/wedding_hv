import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { MAIN_CONTENT_ID } from "./SkipLink";

/** Hauptinhalt der Seite – Sprungziel des Skip-Links. */
export function Main({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <main id={MAIN_CONTENT_ID} tabIndex={-1} className={cn("flex-1", className)}>
      {children}
    </main>
  );
}
