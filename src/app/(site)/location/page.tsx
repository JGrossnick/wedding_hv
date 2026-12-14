import type { Metadata } from "next";
import { Suspense } from "react";
import { Markdown } from "@/components/content/Markdown";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { EventCard } from "@/components/site";
import { Container, Heading, SectionTitle } from "@/components/ui";
import { getPage, getProgramForViewer } from "@/lib/content";
import { requireViewer } from "@/lib/dal";
import { mapsHref } from "@/lib/maps";

export const metadata: Metadata = { title: "Location" };

export default function LocationPage() {
  return (
    <Suspense fallback={<PageSkeleton size="reading" />}>
      <LocationContent />
    </Suspense>
  );
}

async function LocationContent() {
  const viewer = await requireViewer();
  const [page, program] = await Promise.all([getPage("location"), getProgramForViewer(viewer)]);
  const withPlace = program.filter((e) => e.address || e.locationName);
  const multiDay = new Set(program.map((e) => e.startsAt.slice(0, 10))).size > 1;

  return (
    <Container size="reading" className="py-12 sm:py-16">
      <SectionTitle level={1} eyebrow="Anreise" title={page?.title ?? "Location"} />
      {page?.bodyMd.trim() ? <Markdown className="mt-10">{page.bodyMd}</Markdown> : null}

      {withPlace.length > 0 ? (
        <section aria-labelledby="orte" className="mt-16">
          <Heading level={2} id="orte" size="md">
            Orte im Programm
          </Heading>
          <ul className="mt-6 flex flex-col gap-5">
            {withPlace.map((e) => (
              <li key={e.id}>
                <EventCard
                  title={e.title}
                  start={e.startsAt}
                  end={e.endsAt ?? undefined}
                  location={e.locationName ?? undefined}
                  address={e.address ?? undefined}
                  mapHref={mapsHref(e.address ?? e.locationName)}
                  showDate={multiDay}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Container>
  );
}
