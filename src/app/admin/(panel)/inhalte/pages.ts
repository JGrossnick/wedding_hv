import type { PageSlug } from "@/db/schema";

export const PAGE_INFO: Record<PageSlug, { label: string; description: string; href: string }> = {
  home: { label: "Startseite", description: "Begrüßungstext unter Namen und Countdown.", href: "/" },
  location: { label: "Location", description: "Ort, Anreise, Parken, Übernachtung.", href: "/location" },
  datenschutz: { label: "Datenschutz", description: "Öffentlich sichtbar, auch ohne Anmeldung.", href: "/datenschutz" },
  impressum: { label: "Impressum", description: "Öffentlich sichtbar, auch ohne Anmeldung.", href: "/impressum" },
};
