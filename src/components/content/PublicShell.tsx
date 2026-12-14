import type { ReactNode } from "react";
import { Main, SiteFooter } from "@/components/layout";
import { cn } from "@/components/ui/cn";

/** Rahmen öffentlicher Seiten (Login, QR, Datenschutz, Impressum) – ohne Daten aus der DB. */
export function PublicShell({ children, centered = true }: { children: ReactNode; centered?: boolean }) {
  return (
    <>
      <Main
        className={cn(
          "bg-linear-to-b from-surface-muted/70 via-bg to-bg px-5 py-12 sm:py-16",
          centered && "flex items-center justify-center",
        )}
      >
        {children}
      </Main>
      <SiteFooter />
    </>
  );
}
