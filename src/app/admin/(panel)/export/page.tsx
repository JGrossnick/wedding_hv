/**
 * Export-Seite: CSV-Dateien, komplette Sicherung und Auskunft pro Haushalt (DSGVO Art. 15).
 * Downloads laufen über `GET /api/admin/export/...` (Admin-Sitzung, Audit-Log, `no-store`).
 */
import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { Suspense } from "react";
import { Alert, Badge, Card, Heading, SkeletonText } from "@/components/ui";
import { DownloadIcon } from "@/components/ui/icons";
import { db } from "@/db/client";
import { households } from "@/db/schema";
import { requireAdmin } from "@/lib/dal";
import { EXPORT_KINDS, EXPORTS } from "@/lib/stats/exports";

export const metadata: Metadata = { title: "Export" };

const linkClasses =
  "inline-flex min-h-12 items-center gap-2 rounded-full border border-accent bg-surface px-6 font-semibold text-accent " +
  "hover:bg-accent-soft hover:text-accent-strong";

export default function ExportPage() {
  return (
    <Suspense fallback={<SkeletonText lines={6} />}>
      <Exports />
    </Suspense>
  );
}

async function Exports() {
  await requireAdmin();
  const householdRows = await db
    .select({ id: households.id, name: households.displayName })
    .from(households)
    .orderBy(asc(households.displayName), asc(households.id));

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">Verwaltung</p>
        <Heading level={1} size="lg">
          Export
        </Heading>
        <p className="mt-3 max-w-reading text-lg text-ink-muted">
          CSV-Dateien öffnen sich in Excel, Numbers oder LibreOffice (Trennzeichen Semikolon, Umlaute korrekt). Jeder
          Download wird im Protokoll vermerkt.
        </p>
      </div>

      <Alert tone="info" live="off" title="Bitte vertraulich behandeln">
        Die Dateien mit Namen enthalten persönliche Daten und teils Allergien (Gesundheitsdaten). Gib an Location und
        Catering möglichst die anonyme Catering-Datei weiter und lösche heruntergeladene Dateien, wenn du sie nicht mehr
        brauchst.
      </Alert>

      <ul className="grid gap-6 lg:grid-cols-2">
        {EXPORT_KINDS.map((kind) => {
          const e = EXPORTS[kind];
          return (
            <li key={kind}>
              <Card className="flex h-full flex-col gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Heading level={2} size="sm">
                    {e.title}
                  </Heading>
                  {e.personal ? <Badge tone="warning">mit Namen</Badge> : <Badge tone="success">ohne Namen</Badge>}
                </div>
                <p className="flex-1 text-base text-ink">{e.description}</p>
                <p>
                  <a href={`/api/admin/export/${kind}`} download className={linkClasses}>
                    <DownloadIcon size={20} />
                    {kind} herunterladen
                  </a>
                </p>
              </Card>
            </li>
          );
        })}
      </ul>

      <section aria-labelledby="auskunft">
        <Card>
          <Heading level={2} size="sm" id="auskunft">
            Auskunft für einen Haushalt
          </Heading>
          <p className="mt-2 max-w-reading text-base text-ink">
            Wenn ein Gast wissen möchte, was über ihn gespeichert ist (DSGVO Art. 15): Hier bekommst du alle Daten eines
            Haushalts als JSON-Datei zum Weitergeben.
          </p>
          {householdRows.length === 0 ? (
            <p className="mt-4 text-base text-ink-muted">Es sind keine Haushalte angelegt.</p>
          ) : (
            <details className="mt-4">
              <summary className="flex min-h-12 cursor-pointer items-center font-semibold text-accent">
                Haushalt auswählen ({householdRows.length})
              </summary>
              <ul className="mt-2 divide-y divide-line">
                {householdRows.map((h) => (
                  <li key={h.id} className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-1">
                    <span>{h.name}</span>
                    <a
                      href={`/api/admin/export/haushalt/${h.id}`}
                      download
                      className="inline-flex min-h-11 items-center gap-2 font-semibold text-accent underline underline-offset-4"
                    >
                      <DownloadIcon size={18} />
                      Auskunft herunterladen<span className="sr-only"> für {h.name}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      </section>
    </div>
  );
}
