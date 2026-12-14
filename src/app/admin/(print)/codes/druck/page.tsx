import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import QRCode from "qrcode";
import { PrintButton } from "@/components/admin/PrintButton";
import { Alert, Button, Heading, SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { listCodes } from "@/lib/admin/households";
import { parseId } from "@/lib/admin/ids";
import { publicBaseUrl, qrLoginUrl } from "@/lib/admin/public-url";
import { getSiteInfo, loadSettingsFresh } from "@/lib/content";
import { requireAdmin } from "@/lib/dal";

export const metadata: Metadata = { title: "Druckbogen Codes" };

export default function PrintCodesPage({ searchParams }: PageProps<"/admin/codes/druck">) {
  return (
    <Suspense fallback={<SkeletonText lines={8} />}>
      <PrintSheet searchParams={searchParams} />
    </Suspense>
  );
}

/** QR-Code als SVG (serverseitig) → data-URI für <img> (CSP erlaubt `img-src data:`). */
async function qrDataUri(url: string): Promise<string> {
  const svg = await QRCode.toString(url, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    color: { dark: "#363636", light: "#ffffff" },
  });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

async function PrintSheet({ searchParams }: { searchParams: PageProps<"/admin/codes/druck">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const rawIds = Array.isArray(sp.ids) ? sp.ids : typeof sp.ids === "string" ? sp.ids.split(",") : [];
  const ids = rawIds.map(parseId).filter((v): v is number => v !== null).slice(0, 500);
  const [items, settings, info, hdrs] = await Promise.all([listCodes(db, ids), loadSettingsFresh(), getSiteInfo(), headers()]);
  const base = publicBaseUrl(settings.public_url, hdrs);
  const cards = await Promise.all(
    items
      .filter((h) => h.code)
      .map(async (h) => ({ ...h, qr: await qrDataUri(qrLoginUrl(base, h.code!)) })),
  );
  const missing = items.length - cards.length;
  const host = new URL(base).host;

  return (
    <div className="mx-auto max-w-page">
      <div className="mb-8 flex flex-col gap-4 print:hidden">
        <Heading level={1} size="lg">
          Druckbogen: Codes &amp; QR
        </Heading>
        <p className="max-w-reading text-base text-ink-muted">
          {cards.length} {cards.length === 1 ? "Karte" : "Karten"} zum Ausschneiden (A4, je 4 pro Seite). Die QR-Codes führen zu{" "}
          <span className="font-semibold text-ink">{base}/l</span> – der Code steht nur hinter dem „#“ und landet so in
          keinem Server-Protokoll.
        </p>
        {missing > 0 ? (
          <Alert tone="warning" live="off">
            Für {missing} {missing === 1 ? "Haushalt" : "Haushalte"} ist kein lesbarer Code gespeichert. Bitte unter „Codes &amp; QR“ neu erzeugen.
          </Alert>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <PrintButton />
          <Button href="/admin/codes" variant="ghost">
            Zurück
          </Button>
        </div>
      </div>

      <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 print:grid-cols-2 print:gap-0" aria-label="Einladungskarten">
        {cards.map((h) => (
          <li
            key={h.id}
            className="flex break-inside-avoid flex-col items-center gap-3 rounded-lg border-2 border-dashed border-line-strong p-6 text-center print:h-[136mm] print:justify-center print:rounded-none print:border print:p-[8mm]"
          >
            <p className="font-script text-4xl text-accent">{info.coupleNames}</p>
            <p className="text-lg font-semibold text-ink">{h.displayName}</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- data-URI, kein Optimierer nötig */}
            <img src={h.qr} alt={`QR-Code zum Anmelden für ${h.displayName}`} width={176} height={176} className="size-44" />
            <p className="text-sm text-ink-muted">Halte die Kamera deines Handys auf den QR-Code und tippe auf den Link.</p>
            <p className="text-sm text-ink-muted">
              Oder öffne <span className="font-semibold text-ink">{host}</span> und gib deinen Code ein:
            </p>
            <p className="font-mono text-3xl font-bold tracking-widest text-ink" data-testid="print-code">
              {h.code}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
