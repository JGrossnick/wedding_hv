/**
 * Proxy (früher Middleware) – NUR optimistische Prüfung (docs/SECURITY.md §6):
 * Ohne wohlgeformtes Sitzungs-Cookie wird früh umgeleitet, damit Unangemeldete nicht einmal
 * die statische Hülle bekommen. Keine DB-Abfrage. Die echte Prüfung macht die DAL
 * (`src/lib/dal.ts`) in jeder Seite, Server Action und jedem Route Handler.
 */
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAMES, isWellFormedSessionToken } from "@/lib/auth/tokens";
import { safeNextPath } from "@/lib/safe-redirect";
import { isDesignsystemEnabled } from "@/lib/designsystem";

const PUBLIC_PATHS = ["/login", "/l", "/admin/login", "/admin/setup", "/datenschutz", "/impressum"];

function matches(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.some((p) => matches(pathname, p))) return true;
  // Design-System-Vorschau: nur in `next dev` (Layout liefert sonst 404).
  if (isDesignsystemEnabled() && matches(pathname, "/designsystem")) return true;
  return false;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  const hasCookie = SESSION_COOKIE_NAMES.some((name) => isWellFormedSessionToken(request.cookies.get(name)?.value));
  if (hasCookie) return NextResponse.next();

  if (matches(pathname, "/api")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  if (matches(pathname, "/admin")) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  const target = new URL("/login", request.url);
  const next = safeNextPath(pathname, "");
  if (next && next !== "/") target.searchParams.set("next", next);
  return NextResponse.redirect(target);
}

export const config = {
  // Statische Assets, Next-Interna und robots.txt ausnehmen. /api bleibt bewusst abgedeckt.
  matcher: ["/((?!_next/static|_next/image|__nextjs|favicon.ico|robots.txt|fonts/).*)"],
};
