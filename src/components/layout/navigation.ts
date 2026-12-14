/** Hauptnavigation der Gästeseite (Reihenfolge = Anzeige-Reihenfolge). */
export type NavItem = { href: string; label: string };

export const SITE_NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Home" },
  { href: "/blog", label: "Blog" },
  { href: "/location", label: "Location" },
  { href: "/fotos", label: "Fotos" },
  { href: "/zusage", label: "Zusage" },
];

export type AdminNavKey =
  | "overview"
  | "guests"
  | "codes"
  | "program"
  | "blog"
  | "photos"
  | "content"
  | "settings"
  | "export";

export const ADMIN_NAV_ITEMS: readonly (NavItem & { key: AdminNavKey })[] = [
  { key: "overview", href: "/admin", label: "Übersicht" },
  { key: "guests", href: "/admin/gaeste", label: "Gäste" },
  { key: "codes", href: "/admin/codes", label: "Codes & QR" },
  { key: "program", href: "/admin/programm", label: "Programm" },
  { key: "blog", href: "/admin/blog", label: "Blog" },
  { key: "photos", href: "/admin/fotos", label: "Fotos" },
  { key: "content", href: "/admin/inhalte", label: "Inhalte" },
  { key: "settings", href: "/admin/einstellungen", label: "Einstellungen" },
  { key: "export", href: "/admin/export", label: "Export" },
];

/**
 * Ist `href` die aktuelle Seite (oder ein Unterpfad davon)?
 * `exactRoots` (z. B. "/" oder "/admin") gelten nur bei exakter Übereinstimmung.
 */
export function isActivePath(pathname: string | null, href: string, exactRoots: readonly string[] = ["/"]) {
  if (!pathname) return false;
  if (exactRoots.includes(href)) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Server Action zum Abmelden (wird als Prop übergeben, nie hier implementiert). */
export type LogoutAction = (formData: FormData) => void | Promise<void>;
