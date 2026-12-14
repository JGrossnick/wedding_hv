/**
 * Admin-Export: `GET /api/admin/export/<art>` mit art ∈ EXPORT_KINDS (z. B. „gaesteliste.csv“).
 * Nur mit Admin-Sitzung (401 ohne, 403 für Gäste). Jeder Download landet im Audit-Log.
 */
import { db } from "@/db/client";
import { loadSettingsFresh } from "@/lib/content";
import { audit } from "@/lib/dal";
import { EXPORTS, downloadHeaders, exportFilename, isExportKind } from "@/lib/stats/exports";
import { adminOrErrorResponse, jsonError } from "@/lib/stats/http";

export async function GET(_request: Request, ctx: RouteContext<"/api/admin/export/[art]">) {
  const auth = await adminOrErrorResponse();
  if ("response" in auth) return auth.response;
  const { art } = await ctx.params;
  if (!isExportKind(art)) return jsonError(404, "not_found");

  const now = new Date();
  const settings = await loadSettingsFresh();
  const definition = EXPORTS[art];
  let body: string;
  try {
    body = await definition.build(db, now);
  } catch (error) {
    console.error("export_failed", { kind: art, error: error instanceof Error ? error.name : "unknown" });
    return jsonError(500, "export_failed");
  }
  await audit(auth.admin, "export.download", "export", art);
  return new Response(body, { headers: downloadHeaders(definition.contentType, exportFilename(art, now, settings.timezone)) });
}
