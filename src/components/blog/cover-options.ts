import type { PhotoSummary } from "@/lib/content";
import type { CoverOption } from "./PostEditor";

export function coverOptions(photos: PhotoSummary[]): CoverOption[] {
  return photos.slice(0, 60).map((p) => ({ id: p.id, label: p.caption?.slice(0, 40) || `Foto ${p.id}` }));
}
