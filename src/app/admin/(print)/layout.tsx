/**
 * Druckansichten des Admin-Bereichs (ohne Seitenleiste). Jede Seite prüft `requireAdmin()`
 * selbst hinter <Suspense>.
 */
import type { ReactNode } from "react";
import { Main } from "@/components/layout";

export default function AdminPrintLayout({ children }: { children: ReactNode }) {
  return <Main className="bg-surface px-5 py-8 print:p-0 sm:px-8">{children}</Main>;
}
