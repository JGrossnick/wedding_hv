import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { CoupleNames } from "./CoupleNames";
import { SITE_NAV_ITEMS, type LogoutAction } from "./navigation";
import { SiteNav } from "./SiteNav";

export type SiteHeaderProps = {
  /** Namen des Paares aus den Einstellungen, z. B. „Viviane & Hannes“. */
  coupleNames: string;
  /** Link „Verwaltung“ zeigen (nur für Admins – Rechte trotzdem serverseitig prüfen!). */
  showAdminLink?: boolean;
  /** Server Action zum Abmelden; ohne Prop kein Abmelden-Button. */
  logoutAction?: LogoutAction;
};

/** Kopfbereich der Gästeseite: Namen des Paares + Navigation. */
export function SiteHeader({ coupleNames, showAdminLink, logoutAction }: SiteHeaderProps) {
  return (
    <header className="relative border-b border-line bg-bg">
      <Container className="flex items-center justify-between gap-2 py-3 sm:gap-4 md:flex-col md:gap-2 md:pt-7 md:pb-3">
        <Link
          href="/"
          className="inline-flex min-h-11 min-w-0 items-center rounded-md text-accent transition-opacity hover:opacity-80"
        >
          <CoupleNames names={coupleNames} className="text-[1.75rem] leading-none sm:text-[2rem] sm:whitespace-nowrap md:text-[2.75rem]" />
          <span className="sr-only"> – zur Startseite</span>
        </Link>
        <SiteNav items={SITE_NAV_ITEMS} showAdminLink={showAdminLink} logoutAction={logoutAction} />
      </Container>
    </header>
  );
}
