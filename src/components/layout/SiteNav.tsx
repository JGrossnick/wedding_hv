"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { cn } from "@/components/ui/cn";
import { CloseIcon, LogoutIcon, MenuIcon } from "@/components/ui/icons";
import { isActivePath, type LogoutAction, type NavItem } from "./navigation";
import { useDisclosureMenu } from "./useDisclosureMenu";

export type SiteNavProps = {
  items: readonly NavItem[];
  showAdminLink?: boolean;
  adminHref?: string;
  logoutAction?: LogoutAction;
};

/**
 * Hauptnavigation: ab Tablet als Linkleiste, auf dem Handy als
 * ausklappbares Menü. Der aktive Reiter trägt `aria-current="page"`.
 *
 * `usePathname` kann bei dynamischen Routen (z. B. /blog/[slug]) während des
 * Prerenderings suspendieren (Cache Components) – daher die Suspense-Grenze
 * mit identischer Navigation ohne Markierung als Fallback.
 */
export function SiteNav(props: SiteNavProps) {
  return (
    <Suspense fallback={<SiteNavView {...props} pathname={null} />}>
      <SiteNavWithPath {...props} />
    </Suspense>
  );
}

function SiteNavWithPath(props: SiteNavProps) {
  const pathname = usePathname();
  return <SiteNavView {...props} pathname={pathname} />;
}

function SiteNavView({
  items,
  showAdminLink = false,
  adminHref = "/admin",
  logoutAction,
  pathname,
}: SiteNavProps & { pathname: string | null }) {
  const { open, toggle, close, panelId, buttonRef, panelRef, onContainerBlur } = useDisclosureMenu();

  return (
    <nav aria-label="Hauptnavigation" className="w-full md:w-auto" onBlur={onContainerBlur}>
      {/* Desktop / Tablet */}
      <div className="hidden items-center justify-center gap-x-1 md:flex">
        <ul className="flex flex-wrap items-center justify-center gap-x-1 lg:gap-x-3">
          {items.map((item) => {
            const active = isActivePath(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative inline-flex min-h-11 items-center px-3 text-sm font-semibold tracking-[0.16em] uppercase transition-colors",
                    "after:absolute after:inset-x-3 after:bottom-1.5 after:h-px after:origin-center after:bg-accent after:transition-transform after:duration-300",
                    active
                      ? "text-accent after:scale-x-100"
                      : "text-ink hover:text-accent after:scale-x-0 hover:after:scale-x-100",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
        {showAdminLink || logoutAction ? (
          <div className="ml-3 flex items-center gap-1 border-l border-line pl-3">
            {showAdminLink ? (
              <Link
                href={adminHref}
                aria-current={isActivePath(pathname, adminHref) ? "page" : undefined}
                className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-ink-muted hover:text-accent aria-[current=page]:text-accent"
              >
                Verwaltung
              </Link>
            ) : null}
            {logoutAction ? (
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-muted hover:text-accent"
                >
                  <LogoutIcon size={18} />
                  Abmelden
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Handy */}
      <div className="md:hidden">
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          className="ml-auto flex min-h-12 min-w-12 cursor-pointer items-center justify-center gap-2 rounded-full px-3 text-base font-semibold text-ink hover:bg-accent-soft"
        >
          {open ? <CloseIcon /> : <MenuIcon />}
          <span>Menü</span>
        </button>
        <div
          ref={panelRef}
          id={panelId}
          hidden={!open}
          className="absolute inset-x-0 top-full z-40 border-y border-line bg-bg shadow-raised"
        >
          <ul className="flex flex-col px-5 py-3">
            {items.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href} className="border-b border-line last:border-b-0">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => close()}
                    className={cn(
                      "flex min-h-14 items-center justify-between font-serif text-2xl",
                      active ? "text-accent" : "text-ink",
                    )}
                  >
                    {item.label}
                    {active ? <span className="size-2 rounded-full bg-accent" aria-hidden="true" /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
          {showAdminLink || logoutAction ? (
            <div className="flex flex-col gap-1 border-t border-line bg-surface-muted/60 px-5 py-3">
              {showAdminLink ? (
                <Link
                  href={adminHref}
                  onClick={() => close()}
                  className="flex min-h-12 items-center text-base font-semibold text-ink"
                >
                  Verwaltung
                </Link>
              ) : null}
              {logoutAction ? (
                <form action={logoutAction}>
                  <button
                    type="submit"
                    className="flex min-h-12 w-full cursor-pointer items-center gap-2 text-base font-semibold text-ink"
                  >
                    <LogoutIcon size={20} />
                    Abmelden
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </nav>
  );
}
