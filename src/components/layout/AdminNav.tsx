"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import {
  CameraIcon,
  CloseIcon,
  DocumentIcon,
  DownloadIcon,
  GridIcon,
  ListIcon,
  MenuIcon,
  PenIcon,
  QrIcon,
  SettingsIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { ADMIN_NAV_ITEMS, isActivePath, type AdminNavKey } from "./navigation";
import { useDisclosureMenu } from "./useDisclosureMenu";

const icons: Record<AdminNavKey, ReactNode> = {
  overview: <GridIcon size={20} />,
  guests: <UsersIcon size={20} />,
  codes: <QrIcon size={20} />,
  program: <ListIcon size={20} />,
  blog: <PenIcon size={20} />,
  photos: <CameraIcon size={20} />,
  content: <DocumentIcon size={20} />,
  settings: <SettingsIcon size={20} />,
  export: <DownloadIcon size={20} />,
};

type AdminNavProps = {
  /** Zusätzlicher Inhalt unter der Navigation (z. B. „Zur Website“, Abmelden). */
  footer?: ReactNode;
};

/** Navigation des Admin-Bereichs (Seitenleiste ab Desktop, ausklappbar auf dem Handy). */
export function AdminNav(props: AdminNavProps) {
  return (
    <Suspense fallback={<AdminNavView {...props} pathname={null} />}>
      <AdminNavWithPath {...props} />
    </Suspense>
  );
}

function AdminNavWithPath(props: AdminNavProps) {
  return <AdminNavView {...props} pathname={usePathname()} />;
}

function AdminNavView({ footer, pathname }: AdminNavProps & { pathname: string | null }) {
  const { open, toggle, close, panelId, buttonRef, panelRef, onContainerBlur } = useDisclosureMenu();
  const current = ADMIN_NAV_ITEMS.find((i) => isActivePath(pathname, i.href, ["/admin"]));

  const list = (
    <ul className="flex flex-col gap-0.5">
      {ADMIN_NAV_ITEMS.map((item) => {
        const active = isActivePath(pathname, item.href, ["/admin"]);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={() => close()}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-md px-3 text-base transition-colors",
                active
                  ? "bg-accent-soft font-semibold text-accent-strong"
                  : "text-ink hover:bg-surface-muted hover:text-accent",
              )}
            >
              <span className={active ? "text-accent" : "text-ink-muted"}>{icons[item.key]}</span>
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav aria-label="Verwaltung" onBlur={onContainerBlur}>
      {/* Desktop: dauerhaft sichtbare Seitenleiste */}
      <div className="hidden lg:block">
        {list}
        {footer ? <div className="mt-6 border-t border-line pt-4">{footer}</div> : null}
      </div>
      {/* Handy/Tablet: ausklappbar */}
      <div className="lg:hidden">
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-md border border-line-strong bg-surface px-4 text-base font-semibold text-ink"
        >
          <span className="flex items-center gap-2">
            {open ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
            Menü
          </span>
          {current ? <span className="font-normal text-ink-muted">{current.label}</span> : null}
        </button>
        <div ref={panelRef} id={panelId} hidden={!open} className="mt-2 rounded-lg border border-line bg-surface p-2 shadow-raised">
          {list}
          {footer ? <div className="mt-2 border-t border-line px-1 pt-2">{footer}</div> : null}
        </div>
      </div>
    </nav>
  );
}
