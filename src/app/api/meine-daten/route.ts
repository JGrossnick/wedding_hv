/**
 * Selbstauskunft für Gäste (DATENSCHUTZ-ENTWURF D3, Art. 15/20 DSGVO):
 * `GET /api/meine-daten` → JSON mit den Daten des EIGENEN Haushalts. Haushalt kommt ausschließlich
 * aus der Sitzung (kein ID-Parameter → kein IDOR). Ohne Sitzung 401, Admins 403 (die nutzen
 * /api/admin/export/haushalt/<id>). Nur Lesen; der Abruf wird im Audit-Log vermerkt.
 * Die interne Notiz des Brautpaars (`households.notes`) ist nicht enthalten; eine vollständige
 * Auskunft auf Anfrage liefert der Admin-Export.
 */
import { db } from "@/db/client";
import { loadSettingsFresh } from "@/lib/content";
import { audit, getSession } from "@/lib/dal";
import { buildHouseholdExport } from "@/lib/stats/backup";
import { localDateStamp } from "@/lib/stats/csv";
import { downloadHeaders } from "@/lib/stats/exports";
import { jsonError } from "@/lib/stats/http";

export async function GET() {
  const viewer = await getSession();
  if (!viewer) return jsonError(401, "unauthorized");
  if (viewer.kind !== "guest") return jsonError(403, "forbidden");

  const now = new Date();
  const data = await buildHouseholdExport(db, viewer.householdId, now);
  if (!data) return jsonError(404, "not_found");
  const { notes: _internalNote, ...household } = data.household;
  void _internalNote;
  const settings = await loadSettingsFresh();
  await audit(viewer, "export.self", "household", viewer.householdId);
  return new Response(JSON.stringify({ ...data, household }, null, 2), {
    headers: downloadHeaders("application/json; charset=utf-8", `meine-daten-${localDateStamp(now, settings.timezone)}.json`),
  });
}
