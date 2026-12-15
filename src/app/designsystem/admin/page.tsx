/*
 * TEMPORÄRE VORSCHAU des Admin-Rahmens – VOR DEM RELEASE ENTFERNEN
 * (ganzen Ordner src/app/designsystem löschen).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isDesignsystemEnabled } from "@/lib/designsystem";
import { AdminShell } from "@/components/layout";
import { Badge, Button, Card, Heading } from "@/components/ui";

export const metadata: Metadata = { title: "Admin-Rahmen (Vorschau)" };

async function demoAction() {
  "use server";
}

const stats = [
  { label: "Zusagen", value: "86" },
  { label: "Absagen", value: "12" },
  { label: "Offen", value: "23" },
  { label: "Vegetarisch", value: "18" },
];

export default function AdminShellPreview() {
  // Auch hier prüfen: Layout und Seite rendern parallel – sonst landet der Inhalt im RSC-Payload der 404.
  if (!isDesignsystemEnabled()) notFound();
  return (
    <AdminShell coupleNames="Viviane & Hannes" adminName="Trauzeugin" logoutAction={demoAction}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">Übersicht</p>
          <Heading level={1} size="lg">Guten Tag!</Heading>
        </div>
        <Button variant="secondary">CSV exportieren</Button>
      </div>
      <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <li key={s.label}>
            <Card padding="md">
              <p className="text-sm text-ink-muted">{s.label}</p>
              <p className="mt-1 font-serif text-5xl text-accent lining-nums">{s.value}</p>
            </Card>
          </li>
        ))}
      </ul>
      <Card className="mt-8">
        <Heading level={2} size="sm">Letzte Antworten</Heading>
        <ul className="mt-4 divide-y divide-line">
          {["Familie Muster", "Anna & Tom", "Oma Gerda"].map((n, i) => (
            <li key={n} className="flex min-h-14 items-center justify-between gap-4">
              <span>{n}</span>
              {i === 1 ? <Badge tone="danger">Abgesagt</Badge> : <Badge tone="success">Zugesagt</Badge>}
            </li>
          ))}
        </ul>
      </Card>
    </AdminShell>
  );
}
