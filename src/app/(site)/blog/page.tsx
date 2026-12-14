import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { PostCard } from "@/components/site";
import { Container, EmptyState, PenIcon, SectionTitle } from "@/components/ui";
import { getPublishedPosts } from "@/lib/content";
import { requireViewer } from "@/lib/dal";

export const metadata: Metadata = { title: "Blog" };

export default function BlogPage() {
  return (
    <Container className="py-12 sm:py-16">
      <SectionTitle level={1} title="Blog" eyebrow="Neuigkeiten" subtitle="Hier halten wir dich auf dem Laufenden." />
      <Suspense fallback={<PageSkeleton />}>
        <PostList />
      </Suspense>
    </Container>
  );
}

async function PostList() {
  await requireViewer();
  const posts = await getPublishedPosts();
  if (posts.length === 0) {
    return (
      <EmptyState
        className="mt-12"
        icon={<PenIcon size={32} />}
        title="Noch keine Beiträge"
        description="Schau bald wieder vorbei – hier erscheinen Neuigkeiten rund um die Hochzeit."
      />
    );
  }
  return (
    <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((p) => (
        <li key={p.slug} className="flex">
          <PostCard
            className="w-full"
            title={p.title}
            href={`/blog/${p.slug}`}
            excerpt={p.excerpt ?? undefined}
            date={p.publishedAt}
          />
        </li>
      ))}
    </ul>
  );
}
