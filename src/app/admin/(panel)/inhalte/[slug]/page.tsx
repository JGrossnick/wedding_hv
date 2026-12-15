import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Button, SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { PAGE_SLUGS, type PageSlug } from "@/db/schema";
import { loadPageForEdit } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/dal";
import { PageEditor } from "../PageEditor";
import { PAGE_INFO } from "../pages";

export const metadata: Metadata = { title: "Inhalt bearbeiten" };

export default function EditContentPage({ params }: PageProps<"/admin/inhalte/[slug]">) {
  return (
    <Suspense fallback={<SkeletonText lines={10} />}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: { params: PageProps<"/admin/inhalte/[slug]">["params"] }) {
  await requireAdmin();
  const { slug } = await params;
  if (!(PAGE_SLUGS as readonly string[]).includes(slug)) notFound();
  const page = await loadPageForEdit(db, slug as PageSlug);
  const info = PAGE_INFO[slug as PageSlug];
  return (
    <div className="flex max-w-reading flex-col gap-8">
      <p>
        <Link href="/admin/inhalte" className="prose-link inline-flex min-h-11 items-center">
          ← Alle Inhalte
        </Link>
      </p>
      <AdminPageHeader
        eyebrow="Inhalte"
        title={info.label}
        description={info.description}
        actions={
          <Button href={info.href} variant="secondary">
            Seite ansehen
          </Button>
        }
      />
      <PageEditor revision={page?.updatedAt ?? "neu"} slug={slug} title={page?.title ?? info.label} bodyMd={page?.bodyMd ?? ""} />
    </div>
  );
}
