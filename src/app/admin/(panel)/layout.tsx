/**
 * Admin-Rahmen. `requireAdmin()` läuft hinter <Suspense>, bevor irgendetwas aus dem
 * Admin-Bereich gerendert wird. Jede Admin-Seite und JEDE Admin-Action prüft trotzdem
 * selbst `requireAdmin()` (Layouts rendern bei Client-Navigation nicht neu).
 */
import { Suspense, type ReactNode } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { AdminShell, Main } from "@/components/layout";
import { logout } from "@/app/actions/auth";
import { getSiteInfo } from "@/lib/content";
import { requireAdmin } from "@/lib/dal";

export default function AdminPanelLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <Main>
          <PageSkeleton />
        </Main>
      }
    >
      <AdminFrame>{children}</AdminFrame>
    </Suspense>
  );
}

async function AdminFrame({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const info = await getSiteInfo();
  return (
    <AdminShell coupleNames={info.coupleNames} adminName={admin.displayName} logoutAction={logout}>
      {children}
    </AdminShell>
  );
}
