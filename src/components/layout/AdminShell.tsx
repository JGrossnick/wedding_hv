import Link from "next/link";
import type { ReactNode } from "react";
import { LogoutIcon } from "@/components/ui/icons";
import { AdminNav } from "./AdminNav";
import { CoupleNames } from "./CoupleNames";
import { Main } from "./Main";
import type { LogoutAction } from "./navigation";

export type AdminShellProps = {
  children: ReactNode;
  /** Namen des Paares (aus den Einstellungen). */
  coupleNames: string;
  /** Name der angemeldeten Person, z. B. „Viviane“. */
  adminName?: string;
  /** Server Action zum Abmelden. */
  logoutAction?: LogoutAction;
};

/**
 * Rahmen des Admin-Bereichs: Seitenleiste mit allen Verwaltungsseiten,
 * Inhalt rechts. Rechte werden NICHT hier, sondern in der DAL geprüft.
 */
export function AdminShell({ children, coupleNames, adminName, logoutAction }: AdminShellProps) {
  const footer = (
    <div className="flex flex-col gap-0.5">
      <Link href="/" className="flex min-h-12 items-center rounded-md px-3 text-base text-ink hover:bg-surface-muted hover:text-accent">
        Zur Website
      </Link>
      {logoutAction ? (
        <form action={logoutAction}>
          <button
            type="submit"
            className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-base text-ink hover:bg-surface-muted hover:text-accent"
          >
            <LogoutIcon size={20} />
            Abmelden
          </button>
        </form>
      ) : null}
    </div>
  );

  return (
    <div className="flex min-h-full flex-1 flex-col bg-bg lg:flex-row">
      <aside className="border-b border-line bg-surface px-5 py-4 lg:sticky lg:top-0 lg:h-dvh lg:w-72 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:px-4 lg:py-8">
        <div className="mb-4 px-1 lg:mb-8 lg:px-3">
          <p className="text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">Verwaltung</p>
          <p className="mt-1 text-accent">
            <CoupleNames names={coupleNames} className="text-3xl leading-tight" />
          </p>
          {adminName ? <p className="mt-1 text-sm text-ink-muted">Angemeldet als {adminName}</p> : null}
        </div>
        <AdminNav footer={footer} />
      </aside>
      <Main className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
        <div className="mx-auto max-w-page">{children}</div>
      </Main>
    </div>
  );
}
