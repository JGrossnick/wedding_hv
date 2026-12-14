/**
 * Auskunft pro Haushalt (DSGVO Art. 15): `GET /api/admin/export/haushalt/<id>` → JSON mit allen
 * Daten dieses Haushalts. Nur Admins (401/403), Download wird im Audit-Log protokolliert.
 */
import { z } from "zod";
import { db } from "@/db/client";
import { loadSettingsFresh } from "@/lib/content";
import { audit } from "@/lib/dal";
import { buildHouseholdExport } from "@/lib/stats/backup";
import { localDateStamp } from "@/lib/stats/csv";
import { downloadHeaders } from "@/lib/stats/exports";
import { adminOrErrorResponse, jsonError } from "@/lib/stats/http";

const idSchema = z.coerce.number().int().positive().max(1_000_000_000);

export async function GET(_request: Request, ctx: RouteContext<"/api/admin/export/haushalt/[id]">) {
  const auth = await adminOrErrorResponse();
  if ("response" in auth) return auth.response;
  const parsed = idSchema.safeParse((await ctx.params).id);
  if (!parsed.success) return jsonError(404, "not_found");

  const now = new Date();
  const data = await buildHouseholdExport(db, parsed.data, now);
  if (!data) return jsonError(404, "not_found");
  const settings = await loadSettingsFresh();
  await audit(auth.admin, "export.household", "household", parsed.data);
  const filename = `auskunft-haushalt-${parsed.data}-${localDateStamp(now, settings.timezone)}.json`;
  return new Response(JSON.stringify(data, null, 2), {
    headers: downloadHeaders("application/json; charset=utf-8", filename),
  });
}
