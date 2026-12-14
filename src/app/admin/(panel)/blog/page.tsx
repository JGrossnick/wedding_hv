import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { formatDateShort } from "@/components/site/format";
import { Alert, Badge, Button, Card, EmptyState, PenIcon, PlusIcon, SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { listEditablePosts } from "@/lib/admin/posts";
import { requireAdmin } from "@/lib/dal";

export const metadata: Metadata = { title: "Blog" };

export default function AdminBlogPage({ searchParams }: PageProps<"/admin/blog">) {
  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Blog"
        title="Beiträge"
        description="Alle Beiträge – auch die von Gästen mit Schreibrecht. Entwürfe sehen nur Admins und die Verfasser."
        actions={
          <Button href="/admin/blog/neu" icon={<PlusIcon size={20} />}>
            Neuer Beitrag
          </Button>
        }
      />
      <Suspense fallback={<SkeletonText lines={6} />}>
        <PostList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PostList({ searchParams }: { searchParams: PageProps<"/admin/blog">["searchParams"] }) {
  const admin = await requireAdmin();
  const [posts, sp] = await Promise.all([listEditablePosts(db, admin), searchParams]);
  return (
    <div className="flex flex-col gap-4">
      {sp.geloescht ? <Alert tone="success">Der Beitrag wurde gelöscht.</Alert> : null}
      {posts.length === 0 ? (
        <EmptyState icon={<PenIcon size={32} />} title="Noch keine Beiträge" description="Schreib den ersten Beitrag für eure Gäste." />
      ) : (
        <ul className="flex flex-col gap-3">
          {posts.map((p) => (
            <li key={p.id}>
              <Card padding="none" className="transition-shadow hover:shadow-raised">
                <Link href={`/admin/blog/${p.id}`} className="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-lg font-semibold text-accent">{p.title}</p>
                    <p className="text-sm text-ink-muted">
                      von {p.authorLabel} · zuletzt geändert {formatDateShort(p.updatedAt)}
                    </p>
                  </div>
                  {p.status === "veröffentlicht" ? (
                    <Badge tone="success">Veröffentlicht {p.publishedAt ? formatDateShort(p.publishedAt) : ""}</Badge>
                  ) : (
                    <Badge tone="warning">Entwurf</Badge>
                  )}
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
