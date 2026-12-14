/**
 * Rahmen der geschützten Gästeseiten. Namen/Datum im Kopf und Fuß stammen aus der DB und
 * werden daher erst NACH der Sitzungsprüfung gerendert (hinter <Suspense>, SECURITY.md §7).
 * Jede Seite prüft zusätzlich selbst (Layouts rendern bei Navigation nicht neu).
 */
import { Suspense, type ReactNode } from "react";
import { Main, SiteFooter, SiteHeader } from "@/components/layout";
import { formatDateShort } from "@/components/site/format";
import { logout } from "@/app/actions/auth";
import { getSiteInfo } from "@/lib/content";
import { requireViewer } from "@/lib/dal";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={<SiteHeader coupleNames="" logoutAction={logout} />}>
        <Header />
      </Suspense>
      <Main>{children}</Main>
      <Suspense fallback={<SiteFooter />}>
        <Footer />
      </Suspense>
    </>
  );
}

async function Header() {
  const viewer = await requireViewer();
  const info = await getSiteInfo();
  return <SiteHeader coupleNames={info.coupleNames} showAdminLink={viewer.kind === "admin"} logoutAction={logout} />;
}

async function Footer() {
  await requireViewer();
  const info = await getSiteInfo();
  return <SiteFooter coupleNames={info.coupleNames} dateLabel={formatDateShort(info.weddingDate)} />;
}
