import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Great_Vibes, Source_Sans_3 } from "next/font/google";
import { SkipLink } from "@/components/layout/SkipLink";
import "./globals.css";

// Schriften werden von next/font beim Build geladen und selbst gehostet –
// zur Laufzeit gibt es keine Anfrage an Google (Datenschutz, Regel 7).
// Schreibschrift wie auf der Einladungskarte – NUR für die Namen des Paares
// und große Zierüberschriften (ab ~40 px), nie für Fließtext.
const greatVibes = Great_Vibes({
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-great-vibes",
  display: "swap",
});

// Überschriften und Datum: elegante Garamond-Antiqua (ab ~24 px einsetzen).
const cormorant = Cormorant_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});

// Fließtext: humanistische Grotesk mit großer x-Höhe und klaren Formen.
const sourceSans = Source_Sans_3({
  subsets: ["latin", "latin-ext"],
  variable: "--font-source-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Unsere Hochzeit", template: "%s · Unsere Hochzeit" },
  description: "Private Hochzeitswebsite",
  // Private site: never index anything.
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export const viewport: Viewport = {
  // Entspricht dem Token --color-bg in globals.css.
  themeColor: "#fffdfc",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="de" className={`${greatVibes.variable} ${cormorant.variable} ${sourceSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-bg font-sans text-base text-ink">
        <SkipLink />
        {children}
      </body>
    </html>
  );
}
