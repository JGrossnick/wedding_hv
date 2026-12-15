import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { PostEditor } from "@/components/blog/PostEditor";
import { coverOptions } from "@/components/blog/cover-options";
import { Container, SectionTitle } from "@/components/ui";
import { db } from "@/db/client";
import { loadEditablePost } from "@/lib/admin/posts";
import { getApprovedPhotos } from "@/lib/content";
import { requireViewer } from "@/lib/dal";

export const metadata: Metadata = { title: "Beitrag bearbeiten" };

export default function GuestEditPostPage({ params, searchParams }: PageProps<"/blog/[slug]/bearbeiten">) {
  return (
    <Container size="reading" className="py-12 sm:py-16">
      <SectionTitle level={1} eyebrow="Blog" title="Beitrag bearbeiten" />
      <Suspense fallback={<PageSkeleton size="reading" />}>
        <Editor params={params} searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function Editor({
  params,
  searchParams,
}: {
  params: PageProps<"/blog/[slug]/bearbeiten">["params"];
  searchParams: PageProps<"/blog/[slug]/bearbeiten">["searchParams"];
}) {
  const viewer = await requireViewer();
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) notFound();
  // Nur eigene Beiträge (Admins: alle) – sonst 404, damit fremde Entwürfe nicht auffallen.
  const post = await loadEditablePost(db, viewer, { slug });
  if (!post) notFound();
  const [photos, sp] = await Promise.all([getApprovedPhotos(), searchParams]);
  return (
    <div className="mt-8 flex flex-col gap-6">
      <p>
        <Link href="/blog" className="prose-link inline-flex min-h-11 items-center">
          ← Zum Blog
        </Link>
      </p>
      <PostEditor
        revision={post.updatedAt}
        covers={coverOptions(photos)}
        notice={sp.gespeichert ? "Dein Beitrag ist gespeichert." : undefined}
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
