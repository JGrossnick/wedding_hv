import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SetupForm } from "@/components/auth/SetupForm";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { PublicShell } from "@/components/content/PublicShell";
import { db } from "@/db/client";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/password";
import { readSetupToken } from "@/lib/auth/setup-token";
import { adminExists } from "@/lib/dal-core";

export const metadata: Metadata = { title: "Einrichtung" };

/**
 * Erst-Einrichtung (SECURITY.md §4.4): nur solange KEIN Admin existiert UND `ADMIN_SETUP_TOKEN`
 * gesetzt ist – sonst „nicht gefunden“. Die Action prüft beides erneut.
 */
export default function SetupPage() {
  return (
    <PublicShell>
      <Suspense fallback={<PageSkeleton size="reading" />}>
        <SetupGate />
      </Suspense>
    </PublicShell>
  );
}

async function SetupGate() {
  await connection(); // zur Laufzeit prüfen, nie beim Build
  if (!readSetupToken() || (await adminExists(db))) notFound();
  return <SetupForm passwordMinLength={PASSWORD_MIN_LENGTH} />;
}
