/**
 * Hilfen für Admin-Route-Handler (Exporte). Sitzung kommt aus der DAL (`getSession`), ohne
 * Redirect: keine Sitzung → 401, Gast → 403 (SECURITY.md §7 „Für Route Handler …“).
 */
import "server-only";
import { getSession, type AdminViewer } from "@/lib/dal";

export function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function adminOrErrorResponse(): Promise<{ admin: AdminViewer } | { response: Response }> {
  const viewer = await getSession();
  if (!viewer) return { response: jsonError(401, "unauthorized") };
  if (viewer.kind !== "admin") return { response: jsonError(403, "forbidden") };
  return { admin: viewer };
}
