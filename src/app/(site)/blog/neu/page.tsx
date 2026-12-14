import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { PostEditor } from "@/components/blog/PostEditor";
import { coverOptions } from "@/components/blog/cover-options";
import { Alert, Button, Container, SectionTitle } from "@/components/ui";
import { getApprovedPhotos } from "@/lib/content";
import { hasPermission, requireViewer } from "@/lib/dal";

export const metadata: Metadata = { title: "Neuer Beitrag" };

export default function GuestNewPostPage() {
  return (
    <Container size="reading" className="py-12 sm:py-16">
      <SectionTitle level={1} eyebrow="Blog" title="Neuer Beitrag" />
      <Suspense fallback={<PageSkeleton size="reading" />}>
        <Editor />
      </Suspense>
    </Container>
  );
}

async function Editor() {
  const viewer = await requireViewer();
  if (!hasPermission(viewer, "post")) {
    return (
      <div className="mt-10 flex flex-col items-center gap-6">
        <Alert tone="warning" live="off" className="w-full">
          Für deine Einladung ist das Schreiben von Blogbeiträgen nicht freigeschaltet.
        </Alert>
        <Button href="/blog" variant="secondary">
          Zurück zum Blog
        </Button>
      </div>
    );
  }
  const photos = await getApprovedPhotos();
  return (
    <div className="mt-10">
      <PostEditor
        covers={coverOptions(photos)}
        values={{ title: "", slug: "", excerpt: "", bodyMd: "", coverPhotoId: null, status: "entwurf" }}
      />
    </div>
  );
}
