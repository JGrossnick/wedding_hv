import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Markdown } from "@/components/content/Markdown";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { formatDateMedium, toIso } from "@/components/site";
import { Container, Divider, Heading } from "@/components/ui";
import { filterApprovedPhotoIds, getPublishedPost } from "@/lib/content";
import { requireViewer } from "@/lib/dal";

// Titel bewusst generisch: Metadaten werden vor der Sitzungsprüfung erzeugt.
export const metadata: Metadata = { title: "Blog" };

export default function BlogPostPage({ params }: PageProps<"/blog/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton size="reading" />}>
      <Post params={params} />
    </Suspense>
  );
}

async function Post({ params }: { params: PageProps<"/blog/[slug]">["params"] }) {
  await requireViewer();
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) notFound();
  const cover = post.coverPhotoId ? (await filterApprovedPhotoIds([post.coverPhotoId])).has(post.coverPhotoId) : false;

  return (
    <article className="py-12 sm:py-16">
      <Container size="reading">
        <p className="mb-6">
          <Link href="/blog" className="prose-link inline-flex min-h-11 items-center">
            ← Alle Beiträge
          </Link>
        </p>
        <header className="flex flex-col gap-3">
          <p className="text-sm text-ink-muted">
            <time dateTime={toIso(post.publishedAt)}>{formatDateMedium(post.publishedAt)}</time>
          </p>
          <Heading level={1}>{post.title}</Heading>
          {post.excerpt ? <p className="text-lg text-ink-muted">{post.excerpt}</p> : null}
        </header>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- geschützte Route, kein Optimierer
          <img src={`/api/fotos/${post.coverPhotoId}`} alt="" className="mt-8 w-full rounded-xl" />
        ) : null}
        <Divider variant="floral" className="my-8" />
        <Markdown>{post.bodyMd}</Markdown>
      </Container>
    </article>
  );
}
