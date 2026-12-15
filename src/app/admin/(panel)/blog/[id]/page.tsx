import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { PostEditor } from "@/components/blog/PostEditor";
import { coverOptions } from "@/components/blog/cover-options";
import { Button, SkeletonText } from "@/components/ui";
import { db } from "@/db/client";
import { parseId } from "@/lib/admin/ids";
import { loadEditablePost } from "@/lib/admin/posts";
import { getApprovedPhotos } from "@/lib/content";
import { requireAdmin } from "@/lib/dal";

export const metadata: Metadata = { title: "Beitrag bearbeiten" };

export default function EditPostPage({ params, searchParams }: PageProps<"/admin/blog/[id]">) {
  return (
    <Suspense fallback={<SkeletonText lines={10} />}>
      <Editor params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Editor({
  params,
  searchParams,
}: {
  params: PageProps<"/admin/blog/[id]">["params"];
  searchParams: PageProps<"/admin/blog/[id]">["searchParams"];
}) {
  const admin = await requireAdmin();
  const id = parseId((await params).id);
  if (!id) notFound();
  const [post, photos, sp] = await Promise.all([loadEditablePost(db, admin, { id }), getApprovedPhotos(), searchParams]);
  if (!post) notFound();
  return (
    <div className="flex max-w-reading flex-col gap-8">
      <p>
        <Link href="/admin/blog" className="prose-link inline-flex min-h-11 items-center">
          ← Alle Beiträge
        </Link>
      </p>
      <AdminPageHeader
        eyebrow={`Blog · von ${post.authorLabel}`}
        title="Beitrag bearbeiten"
        actions={
          post.status === "veröffentlicht" ? (
            <Button href={`/blog/${post.slug}`} variant="secondary">
              Ansehen
            </Button>
          ) : undefined
        }
      />
      <PostEditor
        revision={post.updatedAt}
        covers={coverOptions(photos)}
        notice={sp.gespeichert ? "Der Beitrag ist gespeichert." : undefined}
        values={{
          id: post.id,
          title: post.title,
          slug: post.slug,
          excerpt: post.excerpt ?? "",
          bodyMd: post.bodyMd,
          coverPhotoId: post.coverPhotoId,
          status: post.status,
        }}
      />
    </div>
  );
}
