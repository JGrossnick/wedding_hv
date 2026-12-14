import type { Metadata } from "next";
import { PublicShell } from "@/components/content/PublicShell";
import { QrLogin } from "./QrLogin";

export const metadata: Metadata = { title: "Anmelden" };

/** Statische Seite – lädt keine Daten. Der Code kommt nur aus dem URL-Fragment. */
export default function QrLoginPage() {
  return (
    <PublicShell>
      <QrLogin />
    </PublicShell>
  );
}
