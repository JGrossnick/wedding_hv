import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { PostEditor } from "@/components/blog/PostEditor";
import { coverOptions } from "@/components/blog/cover-options";
import { SkeletonText } from "@/components/ui";
import { getApprovedPhotos } from "@/lib/content";
import { requireAdmin } from "@/lib/dal";

export const metadata: Metadata = { title: "Neuer Beitrag" };

export default function NewPostPage() {
  return (
    <div className="flex max-w-reading flex-col gap-8">
      <AdminPageHeader eyebrow="Blog" title="Neuer Beitrag" />
      <Suspense fallback={<SkeletonText lines={10} />}>
        <Editor />
      </Suspense>
    </div>
  );
}

async function Editor() {
  await requireAdmin();
  const photos = await getApprovedPhotos();
  return (
    <PostEditor
      covers={coverOptions(photos)}
      values={{ title: "", slug: "", excerpt: "", bodyMd: "", coverPhotoId: null, status: "entwurf" }}
    />
  );
}
