import type { Metadata } from "next";
import { Suspense } from "react";
import { LegalPage } from "@/components/content/LegalPage";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { PublicShell } from "@/components/content/PublicShell";

export const metadata: Metadata = { title: "Impressum" };

export default function Page() {
  return (
    <PublicShell centered={false}>
      <div className="flex justify-center">
        <Suspense fallback={<PageSkeleton size="reading" />}>
          <LegalPage slug="impressum" fallbackTitle="Impressum" />
        </Suspense>
      </div>
    </PublicShell>
  );
}
