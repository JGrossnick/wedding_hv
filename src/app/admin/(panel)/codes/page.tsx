import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ConfirmAction } from "@/components/forms";
import { Alert, Button, Card, EmptyState, Heading, LogoutIcon, PrinterIcon, QrIcon, RefreshIcon, SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { listCodes } from "@/lib/admin/households";
import { requireAdmin } from "@/lib/dal";
import { logoutAllGuestsAction, regenerateCodeAction } from "./actions";

export const metadata: Metadata = { title: "Codes & QR" };

export default function CodesPage() {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Einladungen"
        title="Codes & QR"
        description="Jeder Haushalt meldet sich mit seinem Code an – oder scannt den QR-Code auf der Einladung."
        actions={
          <Button href="/admin/codes/druck" icon={<PrinterIcon size={20} />}>
            Alle drucken
          </Button>
        }
      />
      <Suspense fallback={<SkeletonText lines={8} />}>
        <CodeList />
      </Suspense>
    </div>
  );
}

async function CodeList() {
  await requireAdmin();
  const items = await listCodes(db);
  return (
    <div className="flex flex-col gap-10">
      {items.length === 0 ? (
        <EmptyState icon={<QrIcon size={32} />} title="Noch keine Haushalte" description="Lege unter „Gäste“ den ersten Haushalt an." />
      ) : (
        // Kein umschließendes <form>: die Bestätigungsdialoge enthalten eigene Formulare
        // (verschachtelte Formulare sind ungültig). Die Checkboxen gehören per `form=` zum Druckformular.
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-3">
            <legend className="sr-only">Haushalte für den Druck auswählen</legend>
            {items.map((h) => (
              <Card key={h.id} className="grid gap-4 sm:grid-cols-[auto_1fr_auto] sm:items-center" padding="md">
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input type="checkbox" name="ids" value={h.id} form="druck-auswahl" className="size-6 accent-accent" />
                  <span className="sr-only">{h.displayName} für den Druck auswählen</span>
                </label>
                <div className="min-w-0">
                  <p className="text-lg font-semibold text-ink">{h.displayName}</p>
                  {h.guestNames.length > 0 ? <p className="text-sm text-ink-muted">{h.guestNames.join(", ")}</p> : null}
                  <p className="mt-1 font-mono text-2xl font-semibold tracking-wider text-accent" data-testid={`code-${h.id}`}>
                    {h.code ?? "– nicht lesbar, bitte neu erzeugen –"}
                  </p>
                </div>
                <ConfirmAction
                  action={regenerateCodeAction}
                  fields={{ id: h.id }}
                  label={
                    <>
                      Neuer Code<span className="sr-only"> für {h.displayName}</span>
                    </>
                  }
                  icon={<RefreshIcon size={20} />}
                  variant="ghost"
                  title={`Neuen Code für „${h.displayName}“ erzeugen?`}
                  description={
                    <div className="flex flex-col gap-3">
                      <Alert tone="warning" live="off">
                        Die alte Einladung funktioniert danach nicht mehr – weder der Code noch der QR-Code.
                      </Alert>
                      <p>Alle Geräte dieses Haushalts werden sofort abgemeldet. Gib den neuen Code bzw. eine neu gedruckte Karte weiter.</p>
                    </div>
                  }
                  confirmLabel="Ja, neuen Code erzeugen"
                />
              </Card>
            ))}
          </fieldset>
          <form id="druck-auswahl" method="get" action="/admin/codes/druck">
            <Button type="submit" variant="secondary" icon={<PrinterIcon size={20} />}>
              Auswahl drucken
            </Button>
          </form>
        </div>
      )}

      <section aria-labelledby="abmelden" className="flex max-w-reading flex-col gap-3 border-t border-line pt-8">
        <Heading level={2} size="sm" id="abmelden">
          Alle Gäste abmelden
        </Heading>
        <p className="text-base text-ink-muted">
          Beendet alle Gast-Anmeldungen (z. B. nach der Hochzeit). Die Codes bleiben gültig; Gäste müssen sich neu anmelden.
        </p>
        <ConfirmAction
          action={logoutAllGuestsAction}
          label="Alle Gäste abmelden"
          icon={<LogoutIcon size={20} />}
          variant="secondary"
          title="Alle Gäste abmelden?"
          description="Alle Gäste werden auf allen Geräten abgemeldet. Admins bleiben angemeldet."
          confirmLabel="Ja, alle abmelden"
        />
      </section>
    </div>
  );
}
