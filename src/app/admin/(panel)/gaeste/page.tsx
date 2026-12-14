import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Alert, Badge, Button, Card, EmptyState, Input, PlusIcon, Select, SkeletonText, UsersIcon, type BadgeTone } from "@/components/ui";
import { db } from "@/db/client";
import {
  RESPONSE_STATE_LABELS,
  filterHouseholds,
  listHouseholds,
  type ResponseState,
} from "@/lib/admin/households";
import { parseId } from "@/lib/admin/ids";
import { requireAdmin } from "@/lib/dal";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Gäste" };

const STATES = Object.keys(RESPONSE_STATE_LABELS) as ResponseState[];
const STATE_TONES: Record<ResponseState, BadgeTone> = {
  keine: "warning",
  teilweise: "accent",
  vollständig: "success",
  "nicht nötig": "neutral",
};

export default function GuestsPage({ searchParams }: PageProps<"/admin/gaeste">) {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Gäste"
        title="Gäste & Haushalte"
        description="Jede Einladung ist ein Haushalt mit eigenem Code. Hier legst du Personen, Rechte und Einladungen fest."
        actions={
          <Button href="/admin/gaeste/neu" icon={<PlusIcon size={20} />}>
            Neuer Haushalt
          </Button>
        }
      />
      <Suspense fallback={<SkeletonText lines={6} />}>
        <HouseholdList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function HouseholdList({ searchParams }: { searchParams: PageProps<"/admin/gaeste">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  // Direktlink aus dem Dashboard: /admin/gaeste?haushalt=<id> → Haushalt öffnen.
  const direct = parseId(typeof sp.haushalt === "string" ? sp.haushalt : null);
  if (direct) redirect(`/admin/gaeste/${direct}`);
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const stateParam = typeof sp.status === "string" ? sp.status : "alle";
  const state = (STATES as string[]).includes(stateParam) ? (stateParam as ResponseState) : "alle";
  const all = await listHouseholds(db);
  const items = filterHouseholds(all, q, state);
  const people = all.reduce((n, h) => n + h.guestCount, 0);

  return (
    <div className="flex flex-col gap-6">
      {sp.geloescht ? (
        <Alert tone="success" live="polite">
          Der Haushalt wurde gelöscht.
        </Alert>
      ) : null}
      <form method="get" role="search" aria-label="Gäste durchsuchen" className="grid gap-4 sm:grid-cols-[1fr_16rem_auto] sm:items-end">
        <div className="flex flex-col gap-2">
          <label htmlFor="q" className="text-base font-semibold text-ink">
            Suche
          </label>
          <Input id="q" name="q" type="search" defaultValue={q} placeholder="Name eines Haushalts oder einer Person" />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="status" className="text-base font-semibold text-ink">
            Antwort
          </label>
          <Select
            id="status"
            name="status"
            defaultValue={state}
            options={[{ value: "alle", label: "Alle" }, ...STATES.map((s) => ({ value: s, label: RESPONSE_STATE_LABELS[s] }))]}
          />
        </div>
        <Button type="submit" variant="secondary">
          Filtern
        </Button>
      </form>

      <p className="text-base text-ink-muted" aria-live="polite">
        {items.length === all.length
          ? `${all.length} Haushalte mit ${people} Personen`
          : `${items.length} von ${all.length} Haushalten`}
      </p>

      {items.length === 0 ? (
        <EmptyState
          icon={<UsersIcon size={32} />}
          title={all.length === 0 ? "Noch keine Haushalte" : "Keine Treffer"}
          description={all.length === 0 ? "Lege den ersten Haushalt an – der Code entsteht automatisch." : "Ändere die Suche oder den Filter."}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((h) => (
            <li key={h.id}>
              <Card padding="none" className="transition-shadow hover:shadow-raised">
                <Link
                  href={`/admin/gaeste/${h.id}`}
                  className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                >
                  <div className="min-w-0">
                    <p className="text-lg font-semibold text-accent">{h.displayName}</p>
                    <p className="text-base text-ink-muted">
                      {h.guestNames.length > 0 ? h.guestNames.join(", ") : "Noch keine Personen"}
                    </p>
                    <p className="text-sm text-ink-muted">
                      {h.eventTitles.length > 0 ? `Eingeladen: ${h.eventTitles.join(", ")}` : "Zu keinem Programmpunkt eingeladen"}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Badge tone={STATE_TONES[h.state]}>{RESPONSE_STATE_LABELS[h.state]}</Badge>
                    {h.accepted > 0 ? <Badge tone="success">{h.accepted} Zusagen</Badge> : null}
                    {h.declined > 0 ? <Badge tone="neutral">{h.declined} Absagen</Badge> : null}
                    {h.canPost ? <Badge tone="accent">Blog</Badge> : null}
                    {h.canUpload ? <Badge tone="accent">Fotos</Badge> : null}
                  </div>
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
