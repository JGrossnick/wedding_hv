/**
 * Löschfristen (PLAN §8): Stichtage, Status und Lösch-Knöpfe mit doppelter Bestätigung.
 * Bewusst KEIN automatisches Löschen – nur Hinweise (hier und im Dashboard) und ein Admin-Klick.
 */
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { formatDateLong, formatDateShort } from "@/components/site/format";
import { daysLabel } from "@/components/stats/format";
import { Alert, Badge, Button, Card, Heading, SkeletonText } from "@/components/ui";
import { DownloadIcon } from "@/components/ui/icons";
import { loadSettingsFresh } from "@/lib/content";
import { requireAdmin } from "@/lib/dal";
import { computeRetentionDeadlines, retentionStatus, type RetentionStatus } from "@/lib/retention/deadlines";
import { purgeMediaAction, purgePlanningAction } from "./actions";
import { PurgeForm } from "./PurgeForm";

export const metadata: Metadata = { title: "Datenschutz & Löschfristen" };

export default function PrivacySettingsPage() {
  return (
    <Suspense fallback={<SkeletonText lines={6} />}>
      <PrivacySettings />
    </Suspense>
  );
}

async function PrivacySettings() {
  await requireAdmin();
  const settings = await loadSettingsFresh();
  const now = new Date();
  const deadlines = computeRetentionDeadlines(settings.wedding_date, settings.timezone);
  const planning = retentionStatus(deadlines.planning, now);
  const media = retentionStatus(deadlines.media, now);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">Einstellungen</p>
        <Heading level={1} size="lg">
          Datenschutz &amp; Löschfristen
        </Heading>
        <p className="mt-3 max-w-reading text-lg text-ink-muted">
          Nach der Hochzeit löschen wir die Daten der Gäste in zwei Stufen. Die Website erinnert dich, löscht aber nie
          von selbst – so geht nichts verloren, falls sich das Datum verschiebt.
        </p>
      </div>

      <Alert tone="info" live="off" title="Vor dem Löschen: Sicherung herunterladen">
        <p>
          Lade zuerst die komplette Sicherung herunter und bewahre sie sicher auf (sie enthält Gesundheitsdaten). Für die
          Danksagungskarten hilft außerdem die Gästeliste.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <a
            href="/api/admin/export/backup.json"
            download
            className="inline-flex min-h-12 items-center gap-2 rounded-full border border-accent bg-surface px-6 font-semibold text-accent hover:bg-accent-soft"
          >
            <DownloadIcon size={20} />
            Sicherung herunterladen
          </a>
          <Button href="/admin/export" variant="ghost">
            Alle Exporte
          </Button>
        </div>
      </Alert>

      <p className="text-base text-ink">
        Hochzeit laut Einstellungen: <strong className="font-semibold">{formatDateLong(settings.wedding_date)}</strong>
      </p>

      <PurgeSection
        id="planung"
        title="Planungsdaten"
        status={planning}
        what="Zusagen, Essenswünsche, Allergien, Nachrichten und die Gästeliste: alle Haushalte samt Personen und Gast-Anmeldungen."
        keeps="Bleiben erhalten: Admins, Programmpunkte, Seiten, Einstellungen, Fotos und Blog (eigene Frist)."
      >
        <PurgeForm action={purgePlanningAction} buttonLabel="Planungsdaten endgültig löschen" idPrefix="planung" />
      </PurgeSection>

      <PurgeSection
        id="medien"
        title="Fotos & Blog"
        status={media}
        what="Alle Fotos (Datenbank und Bilddateien im Speicher) und alle Blogartikel."
        keeps="Bleiben erhalten: Admins, Programmpunkte, Seiten und Einstellungen."
      >
        <PurgeForm action={purgeMediaAction} buttonLabel="Fotos & Blog endgültig löschen" idPrefix="medien" />
      </PurgeSection>
    </div>
  );
}

function PurgeSection({
  id,
  title,
  status,
  what,
  keeps,
  children,
}: {
  id: string;
  title: string;
  status: RetentionStatus;
  what: string;
  keeps: string;
  children: ReactNode;
}) {
  const months = status.deadline.months;
  return (
    <section aria-labelledby={`${id}-titel`}>
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={2} size="sm" id={`${id}-titel`}>
          {title}
        </Heading>
        {status.due ? (
          <Badge tone="warning">Fällig seit {formatDateShort(status.deadline.dueAt)}</Badge>
        ) : (
          <Badge tone="neutral">Fällig ab {formatDateShort(status.deadline.dueAt)}</Badge>
        )}
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-base sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">Frist</dt>
        <dd>{months} Monate nach der Hochzeit</dd>
        <dt className="font-semibold">Stichtag</dt>
        <dd>
          <time dateTime={status.deadline.date}>{formatDateLong(status.deadline.dueAt)}</time>
          {status.due ? " – jetzt fällig" : ` – noch ${daysLabel(status.daysUntilDue)}`}
        </dd>
        <dt className="font-semibold">Wird gelöscht</dt>
        <dd>{what}</dd>
        <dt className="font-semibold">Bleibt</dt>
        <dd>{keeps.replace(/^Bleiben erhalten: /, "")}</dd>
      </dl>
      {!status.due ? (
        <Alert tone="warning" live="off" className="mt-5">
          Die Frist ist noch nicht erreicht. Lösche nur vorher, wenn du dir sicher bist (z. B. wenn die Feier abgesagt wurde).
        </Alert>
      ) : null}
      <div className="mt-6 border-t border-line pt-6">{children}</div>
    </Card>
    </section>
  );
}
