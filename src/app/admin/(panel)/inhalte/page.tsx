import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { formatDateShort } from "@/components/site/format";
import { Card, DocumentIcon, SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { PAGE_SLUGS } from "@/db/schema";
import { loadPageForEdit } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/dal";
import { PAGE_INFO } from "./pages";

export const metadata: Metadata = { title: "Inhalte" };

export default function ContentPage() {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader eyebrow="Texte" title="Inhalte" description="Texte der Seiten bearbeiten – mit Vorschau, bevor du speicherst." />
      <Suspense fallback={<SkeletonText lines={6} />}>
        <PageList />
      </Suspense>
    </div>
  );
}

async function PageList() {
  await requireAdmin();
  const pages = await Promise.all(PAGE_SLUGS.map(async (slug) => ({ slug, row: await loadPageForEdit(db, slug) })));
  return (
    <ul className="grid max-w-page gap-4 sm:grid-cols-2">
      {pages.map(({ slug, row }) => (
        <li key={slug}>
          <Card padding="none" className="h-full transition-shadow hover:shadow-raised">
            <Link href={`/admin/inhalte/${slug}`} className="flex h-full gap-4 p-6">
              <DocumentIcon size={28} className="mt-1 shrink-0 text-accent" />
              <div>
                <p className="text-lg font-semibold text-accent">{PAGE_INFO[slug].label}</p>
                <p className="text-base text-ink-muted">{PAGE_INFO[slug].description}</p>
                <p className="mt-1 text-sm text-ink-muted">
                  {row ? `Zuletzt geändert am ${formatDateShort(row.updatedAt)}` : "Noch kein Text"}
                </p>
              </div>
            </Link>
          </Card>
        </li>
      ))}
    </ul>
  );
}
