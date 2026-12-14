/**
 * Admin-Dashboard (A13): Zusagen, Rücklauf, Essen, Allergien, Fotos, Audit-Log, Login-Bremse,
 * Löschfristen. `requireAdmin()` IMMER zuerst; alle Daten frisch (kein `use cache` – Zusagen und
 * Allergien sind Gesundheits-/Personendaten, SECURITY.md §7 Regel 4).
 */
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BarTable, Meter } from "@/components/stats/charts";
import { daysLabel, formatBytes, formatPercent } from "@/components/stats/format";
import { formatDateLong, formatDateShort, formatTime } from "@/components/site/format";
import { Alert, Badge, Card, EmptyState, Heading, SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { DIET_OPTIONS } from "@/db/schema";
import { loadSettingsFresh } from "@/lib/content";
import { requireAdmin } from "@/lib/dal";
import { computeRetentionDeadlines, retentionStatus } from "@/lib/retention/deadlines";
import { DIET_LABELS } from "@/lib/stats/csv";
import { getLoginBrakeStatus, getRecentAuditEntries, getResponseProgress } from "@/lib/stats/dashboard";
import {
  getAllergyList,
  getDietDistributionByEvent,
  getPhotoStorageUsage,
  getRsvpSummaryByEvent,
  type StatusCounts,
} from "@/lib/stats/queries";

export const metadata: Metadata = { title: "Übersicht" };

export default function AdminHomePage() {
  return (
    <Suspense fallback={<SkeletonText lines={8} />}>
      <Dashboard />
    </Suspense>
  );
}

const STORAGE_WARN_RATIO = 0.8;

async function Dashboard() {
  const admin = await requireAdmin();
  const settings = await loadSettingsFresh();
  const now = new Date();

  const [summary, progress, diets, allergies, storage, auditEntries, brake] = await Promise.all([
    getRsvpSummaryByEvent(db),
    getResponseProgress(db),
    getDietDistributionByEvent(db),
    getAllergyList(db),
    getPhotoStorageUsage(db, settings.photo_storage_limit_bytes),
    getRecentAuditEntries(db, 10),
    getLoginBrakeStatus(db, "guest", now),
  ]);

  const deadline = new Date(settings.rsvp_deadline);
  const msLeft = deadline.getTime() - now.getTime();
  const retention = computeRetentionDeadlines(settings.wedding_date, settings.timezone);
  const planningDue = retentionStatus(retention.planning, now);
  const mediaDue = retentionStatus(retention.media, now);
  const storageRatio = storage.usedRatio ?? 0;
  const pending = storage.byStatus.ausstehend.count;

  return (
    <div className="flex flex-col gap-10">
      <div>
        <p className="text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">Übersicht</p>
        <Heading level={1} size="lg">
          Hallo {admin.displayName}!
        </Heading>
      </div>

      {/* Wichtige Hinweise zuerst */}
      <div className="flex flex-col gap-4 empty:hidden">
        {planningDue.due || mediaDue.due ? (
          <Alert tone="warning" live="off" title="Eine Löschfrist ist fällig">
            {planningDue.due ? (
              <p>
                Zusagen, Allergien und Gästeliste sollten seit dem {formatDateShort(retention.planning.dueAt)} gelöscht
                werden.
              </p>
            ) : null}
            {mediaDue.due ? (
              <p>Fotos und Blog sollten seit dem {formatDateShort(retention.media.dueAt)} gelöscht werden.</p>
            ) : null}
            <p className="mt-2">
              <Link href="/admin/einstellungen/datenschutz" className="font-semibold text-accent underline underline-offset-4">
                Zu den Löschfristen
              </Link>
            </p>
          </Alert>
        ) : null}
        <LoginBrakeAlert brake={brake} />
        {storageRatio >= STORAGE_WARN_RATIO ? (
          <Alert tone="warning" live="off" title="Der Foto-Speicher ist fast voll">
            {formatPercent(storageRatio)} der Obergrenze sind belegt. Lösche abgelehnte Fotos oder erhöhe die Obergrenze in
            den Einstellungen (höchstens bis zum Limit von Vercel Blob).
          </Alert>
        ) : null}
      </div>

      {/* Rücklauf + Frist */}
      <section aria-labelledby="ruecklauf" className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <Heading level={2} size="sm" id="ruecklauf">
            Rücklauf
          </Heading>
          <div className="mt-4">
            <Meter
              value={progress.complete}
              max={progress.invited}
              tone={progress.ratio >= 1 ? "success" : "accent"}
              label={
                <>
                  <strong className="font-semibold">
                    {progress.complete} von {progress.invited}
                  </strong>{" "}
                  eingeladenen Haushalten haben vollständig geantwortet ({formatPercent(progress.ratio)}).
                </>
              }
            />
            <p className="mt-3 text-sm text-ink-muted">
              {progress.partial} teilweise beantwortet · {progress.none} noch ohne Antwort
            </p>
          </div>
        </Card>
        <Card>
          <Heading level={2} size="sm">
            Zusage-Frist
          </Heading>
          <p className="mt-4 font-serif text-4xl text-accent lining-nums">
            {msLeft > 0 ? daysLabel(Math.ceil(msLeft / 86_400_000)) : "Abgelaufen"}
          </p>
          <p className="mt-2 text-base text-ink">
            {msLeft > 0 ? "bis zum " : "seit dem "}
            <time dateTime={deadline.toISOString()}>
              {formatDateLong(deadline)}, {formatTime(deadline)} Uhr
            </time>
          </p>
        </Card>
      </section>

      {/* Zusagen je Programmpunkt */}
      <section aria-labelledby="zusagen" className="flex flex-col gap-4">
        <Heading level={2} size="md" id="zusagen">
          Zusagen je Programmpunkt
        </Heading>
        {summary.length === 0 ? (
          <EmptyState headingLevel={3} title="Noch keine Programmpunkte" description="Lege unter „Programm“ Programmpunkte mit Zusage an." />
        ) : (
          <div className="flex flex-col gap-6">
            {summary.map((e) => (
              <Card key={e.eventId} as="article">
                <Heading level={3} size="sm">
                  {e.title}
                </Heading>
                <p className="mt-1 text-sm text-ink-muted">
                  {formatDateShort(e.startsAt)}, {formatTime(e.startsAt)} Uhr · {e.invitedHouseholds}{" "}
                  {e.invitedHouseholds === 1 ? "Haushalt" : "Haushalte"} eingeladen
                </p>
                <dl className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Tile label="Eingeladen" counts={e} pick="total" />
                  <Tile label="Zugesagt" counts={e} pick="zugesagt" tone="success" />
                  <Tile label="Abgesagt" counts={e} pick="abgesagt" tone="danger" />
                  <Tile label="Offen" counts={e} pick="offen" tone="warning" />
                </dl>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Noch keine Antwort */}
      <section aria-labelledby="offen">
        <Card>
          <Heading level={2} size="sm" id="offen">
            Noch keine (vollständige) Antwort
          </Heading>
          {progress.open.length === 0 ? (
            <p className="mt-4 text-base text-ink">Alle eingeladenen Haushalte haben geantwortet.</p>
          ) : (
            <ScrollTable label="Haushalte ohne vollständige Antwort">
              <table className="mt-4 w-full min-w-[32rem] border-collapse text-left">
                <caption className="sr-only">
                  Haushalte ohne vollständige Antwort ({progress.open.length}), mit Link zur Bearbeitung
                </caption>
                <thead>
                  <tr className="border-b border-line text-sm text-ink-muted">
                    <th scope="col" className="py-2 pr-4 font-semibold">Haushalt</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Personen</th>
                    <th scope="col" className="py-2 font-semibold">Stand</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {progress.open.map((h) => (
                    <tr key={h.householdId}>
                      <th scope="row" className="py-2 pr-4 font-normal">
                        <Link
                          href={`/admin/gaeste?haushalt=${h.householdId}`}
                          className="inline-flex min-h-11 items-center text-accent underline underline-offset-4 hover:text-accent-strong"
                        >
                          {h.displayName}
                        </Link>
                      </th>
                      <td className="py-2 pr-4 tabular-nums">{h.guestCount}</td>
                      <td className="py-2">
                        {h.state === "keine" ? (
                          <Badge tone="warning">Noch keine Antwort</Badge>
                        ) : (
                          <Badge tone="neutral">
                            Teilweise: {h.openSlots} von {h.totalSlots} offen
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          )}
        </Card>
      </section>

      {/* Essenswünsche */}
      <section aria-labelledby="essen" className="flex flex-col gap-4">
        <Heading level={2} size="md" id="essen">
          Essenswünsche
        </Heading>
        <p className="-mt-2 text-base text-ink-muted">Gezählt werden nur Personen, die zum Programmpunkt zugesagt haben.</p>
        <div className="grid gap-6 lg:grid-cols-2">
          {diets.map((d) => (
            <Card key={d.eventId} as="article">
              <Heading level={3} size="sm">
                {d.title}
              </Heading>
              <p className="mt-1 mb-4 text-sm text-ink-muted">
                {d.total} {d.total === 1 ? "Zusage" : "Zusagen"}
              </p>
              <BarTable
                caption={`Essenswünsche für ${d.title} (Anzahl zugesagter Personen)`}
                labelHeader="Essenswunsch"
                data={DIET_OPTIONS.map((diet) => ({ label: DIET_LABELS[diet] ?? diet, value: d.byDiet[diet] }))}
              />
            </Card>
          ))}
        </div>
      </section>

      {/* Allergien */}
      <section aria-labelledby="allergien">
        <Card>
          <Heading level={2} size="sm" id="allergien">
            Allergien und Unverträglichkeiten
          </Heading>
          <p className="mt-2 text-base text-ink-muted">
            Nur Personen mit Zusage, deren Haushalt in die Verarbeitung eingewilligt hat. Bitte vertraulich behandeln.
          </p>
          {allergies.length === 0 ? (
            <p className="mt-4 text-base text-ink">Bisher keine Angaben.</p>
          ) : (
            <ScrollTable label="Allergien und Unverträglichkeiten">
              <table className="mt-4 w-full min-w-[40rem] border-collapse text-left">
                <caption className="sr-only">
                  Allergien und Unverträglichkeiten zugesagter Gäste mit Einwilligung ({allergies.length} Personen)
                </caption>
                <thead>
                  <tr className="border-b border-line text-sm text-ink-muted">
                    <th scope="col" className="py-2 pr-4 font-semibold">Person</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Allergien</th>
                    <th scope="col" className="py-2 pr-4 font-semibold">Essen</th>
                    <th scope="col" className="py-2 font-semibold">Zugesagt für</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {allergies.map((a) => (
                    <tr key={a.guestId} className="align-top">
                      <th scope="row" className="py-2 pr-4 font-normal">
                        <span className="font-semibold">
                          {a.firstName} {a.lastName}
                        </span>
                        {a.isChild ? <span className="text-ink-muted"> (Kind)</span> : null}
                        <span className="block text-sm text-ink-muted">{a.householdName}</span>
                      </th>
                      <td className="py-2 pr-4">{a.allergies}</td>
                      <td className="py-2 pr-4">{DIET_LABELS[a.diet] ?? a.diet}</td>
                      <td className="py-2">{a.events.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          )}
        </Card>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Fotos */}
        <section aria-labelledby="fotos">
          <Card className="h-full">
            <Heading level={2} size="sm" id="fotos">
              Fotos
            </Heading>
            <div className="mt-4 flex flex-col gap-4">
              <Meter
                value={storage.totalBytes}
                max={storage.limitBytes ?? 0}
                tone={storageRatio >= STORAGE_WARN_RATIO ? "warning" : "accent"}
                label={
                  <>
                    <strong className="font-semibold">{formatBytes(storage.totalBytes)}</strong> von{" "}
                    {formatBytes(storage.limitBytes ?? 0)} belegt ({formatPercent(storageRatio)}) ·{" "}
                    {storage.photoCount} {storage.photoCount === 1 ? "Foto" : "Fotos"}
                  </>
                }
              />
              <p className="text-base text-ink">
                {pending === 0 ? (
                  "Keine Fotos warten auf Freigabe."
                ) : (
                  <>
                    <strong className="font-semibold">{pending}</strong> {pending === 1 ? "Foto wartet" : "Fotos warten"} auf
                    Freigabe.{" "}
                    <Link href="/admin/fotos" className="font-semibold text-accent underline underline-offset-4">
                      Jetzt prüfen
                    </Link>
                  </>
                )}
              </p>
            </div>
          </Card>
        </section>

        {/* Audit-Log */}
        <section aria-labelledby="aenderungen">
          <Card className="h-full">
            <Heading level={2} size="sm" id="aenderungen">
              Letzte Änderungen
            </Heading>
            {auditEntries.length === 0 ? (
              <p className="mt-4 text-base text-ink">Noch keine Einträge.</p>
            ) : (
              <ol className="mt-4 divide-y divide-line">
                {auditEntries.map((a) => (
                  <li key={a.id} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                    <span>
                      <span className="font-semibold">{a.actionLabel}</span>
                      <span className="text-ink-muted"> · {a.actorLabel}</span>
                    </span>
                    <time dateTime={a.createdAt} className="shrink-0 text-sm text-ink-muted tabular-nums">
                      {formatDateShort(a.createdAt)}, {formatTime(a.createdAt)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}

type Pick = keyof StatusCounts;
const tileTone = {
  neutral: "border-line bg-surface",
  success: "border-success/30 bg-success-soft",
  danger: "border-danger/30 bg-danger-soft",
  warning: "border-warning/30 bg-warning-soft",
} as const;

function Tile({
  label,
  counts,
  pick,
  tone = "neutral",
}: {
  label: string;
  counts: { adults: StatusCounts; children: StatusCounts; all: StatusCounts };
  pick: Pick;
  tone?: keyof typeof tileTone;
}) {
  return (
    <div className={`flex flex-col rounded-lg border px-4 py-3 ${tileTone[tone]}`}>
      <dt className="text-sm font-semibold text-ink-muted">{label}</dt>
      <dd className="flex flex-col">
        <span className="font-serif text-4xl text-ink lining-nums">{counts.all[pick]}</span>
        <span className="text-sm text-ink-muted">
          {counts.adults[pick]} {counts.adults[pick] === 1 ? "Erwachsene:r" : "Erwachsene"}
          <br />
          {counts.children[pick]} {counts.children[pick] === 1 ? "Kind" : "Kinder"}
        </span>
      </dd>
    </div>
  );
}

/** Horizontal scrollbarer Bereich für breite Tabellen – per Tastatur erreichbar. */
function ScrollTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="-mx-2 overflow-x-auto px-2">
      {children}
    </div>
  );
}

function LoginBrakeAlert({ brake }: { brake: Awaited<ReturnType<typeof getLoginBrakeStatus>> }) {
  if (brake.state === "gesperrt") {
    return (
      <Alert tone="danger" live="off" title="Gast-Anmeldungen sind gerade gesperrt">
        In den letzten 15 Minuten gab es {brake.recentFailures} fehlgeschlagene Anmeldeversuche (Sperre ab {brake.blockAt}).
        Neue Gäste können sich gerade nicht anmelden; bereits angemeldete Gäste sind nicht betroffen. Die Sperre endet von
        selbst, sobald die Versuche nachlassen.
      </Alert>
    );
  }
  if (brake.state === "gebremst") {
    return (
      <Alert tone="warning" live="off" title="Viele fehlgeschlagene Anmeldungen">
        {brake.recentFailures} Fehlversuche in den letzten 15 Minuten – Anmeldungen werden verlangsamt (ab{" "}
        {brake.slowdownAt}), ab {brake.blockAt} werden neue Gast-Anmeldungen vorübergehend gesperrt.
      </Alert>
    );
  }
  if (brake.blockedInLast24h) {
    return (
      <Alert tone="info" live="off" title="Die Login-Sperre war in den letzten 24 Stunden aktiv">
        Zeitweise gab es bis zu {brake.peakLast24h} Fehlversuche in 15 Minuten. Falls sich Gäste melden, dass die Anmeldung
        nicht klappte: Das war der Schutz vor dem Erraten von Codes.
      </Alert>
    );
  }
  return null;
}
