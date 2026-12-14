import { Container } from "@/components/ui/Container";
import { Skeleton, SkeletonText } from "@/components/ui/Skeleton";

/** Neutraler Lade-Platzhalter (Suspense-Fallback) – enthält keine Daten. */
export function PageSkeleton({ size = "page" }: { size?: "page" | "reading" }) {
  return (
    <Container size={size} className="py-12 sm:py-16">
      <p role="status" className="sr-only">
        Inhalt wird geladen …
      </p>
      <div className="flex flex-col items-center gap-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-4 w-28" />
      </div>
      <SkeletonText lines={5} className="mx-auto mt-12 max-w-reading" />
    </Container>
  );
}
