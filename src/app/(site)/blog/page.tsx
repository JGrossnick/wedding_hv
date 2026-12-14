import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { PostCard, formatDateShort } from "@/components/site";
import { Alert, Badge, Button, Card, Container, EmptyState, Heading, PenIcon, PlusIcon, SectionTitle } from "@/components/ui";
import { db } from "@/db/client";
import { listEditablePosts } from "@/lib/admin/posts";
import { getPublishedPosts } from "@/lib/content";
import { hasPermission, requireViewer, type Viewer } from "@/lib/dal";

export const metadata: Metadata = { title: "Blog" };

export default function BlogPage({ searchParams }: PageProps<"/blog">) {
  return (
    <Container className="py-12 sm:py-16">
      <SectionTitle level={1} title="Blog" eyebrow="Neuigkeiten" subtitle="Hier halten wir dich auf dem Laufenden." />
      <Suspense fallback={<PageSkeleton />}>
        <PostList searchParams={searchParams} />
      </Suspense>
    </Container>
  );
}

async function PostList({ searchParams }: { searchParams: PageProps<"/blog">["searchParams"] }) {
  const viewer = await requireViewer();
  const [posts, sp] = await Promise.all([getPublishedPosts(), searchParams]);
  return (
    <>
      {sp.geloescht ? (
        <Alert tone="success" className="mx-auto mt-8 max-w-reading">
          Der Beitrag wurde gelöscht.
        </Alert>
      ) : null}
      {hasPermission(viewer, "post") ? <OwnPosts viewer={viewer} /> : null}
      {posts.length === 0 ? (
        <EmptyState
          className="mt-12"
          icon={<PenIcon size={32} />}
          title="Noch keine Beiträge"
          description="Schau bald wieder vorbei – hier erscheinen Neuigkeiten rund um die Hochzeit."
        />
      ) : (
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
      )}
    </>
  );
}

/** Eigene Beiträge (inkl. Entwürfe) für Gäste mit Schreibrecht; Admins verwalten im Admin-Bereich. */
async function OwnPosts({ viewer }: { viewer: Viewer }) {
  if (viewer.kind === "admin") {
    return (
      <div className="mt-8 flex justify-center">
        <Button href="/admin/blog" variant="secondary">
          Beiträge verwalten
        </Button>
      </div>
    );
  }
  const own = await listEditablePosts(db, viewer);
  return (
    <Card className="mx-auto mt-10 flex max-w-reading flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={2} size="sm">
          Deine Beiträge
        </Heading>
        <Button href="/blog/neu" icon={<PlusIcon size={20} />}>
          Neuer Beitrag
        </Button>
      </div>
      {own.length === 0 ? (
        <p className="text-base text-ink-muted">Du hast noch nichts geschrieben. Erzähl den anderen Gästen etwas!</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {own.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <Link href={`/blog/${p.slug}/bearbeiten`} className="prose-link inline-flex min-h-11 items-center">
                {p.title}
                <span className="sr-only"> bearbeiten</span>
              </Link>
              {p.status === "veröffentlicht" ? (
                <Badge tone="success">Veröffentlicht {p.publishedAt ? formatDateShort(p.publishedAt) : ""}</Badge>
              ) : (
                <Badge tone="warning">Entwurf</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
