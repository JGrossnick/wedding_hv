import type { Metadata } from "next";
import { Suspense } from "react";
import { Markdown } from "@/components/content/Markdown";
import { PageSkeleton } from "@/components/content/PageSkeleton";
import { RsvpSummary } from "@/components/content/RsvpSummary";
import { EventCard, Hero, PostCard } from "@/components/site";
import { Button, Card, Container, SectionTitle } from "@/components/ui";
import { db } from "@/db/client";
import { filterApprovedPhotoIds, getPage, getProgramForViewer, getPublishedPosts, getSiteInfo } from "@/lib/content";
import { requireViewer, type Viewer } from "@/lib/dal";
import { isAfterDeadline } from "@/lib/rsvp/rules";
import { loadRsvpView, summarizeRsvp } from "@/lib/rsvp/store";
import { mapsHref } from "@/lib/maps";

export const metadata: Metadata = { title: "Home" };

export default function HomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  // Zuerst die Sitzung prüfen, dann Daten laden (SECURITY.md §7 Regel 2).
  const viewer = await requireViewer();
  const [info, page, program, posts] = await Promise.all([
    getSiteInfo(),
    getPage("home"),
    getProgramForViewer(viewer),
    getPublishedPosts(3),
  ]);
  const rsvp = viewer.kind === "guest" ? await loadRsvpView(db, viewer.householdId) : null;
  const heroApproved = info.heroPhotoId > 0 && (await filterApprovedPhotoIds([info.heroPhotoId])).has(info.heroPhotoId);
  const closed = isAfterDeadline(new Date(info.rsvpDeadline), new Date());
  const hasRsvpEvents = rsvp !== null && rsvp.events.length > 0;
  const status = closed ? "closed" : rsvp?.submittedAt ? "answered" : "open";

  return (
    <>
      <Hero
        coupleNames={info.coupleNames}
        date={info.weddingDate}
        location={info.weddingPlace}
        arcLabel={info.siteTitle}
        photo={
          heroApproved ? (
            // eslint-disable-next-line @next/next/no-img-element -- geschützte Route, kein Optimierer
            <img
              src={`/api/fotos/${info.heroPhotoId}`}
              alt={`Foto von ${info.coupleNames}`}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : undefined
        }
        rsvp={hasRsvpEvents ? { deadline: info.rsvpDeadline, status } : undefined}
      />

      {page && page.bodyMd.trim() ? (
        <section aria-labelledby="willkommen" className="bg-surface-muted/60 py-16 sm:py-20">
          <Container size="reading">
            <SectionTitle id="willkommen" title={page.title} />
            <Markdown className="mt-8 text-lg">{page.bodyMd}</Markdown>
          </Container>
        </section>
      ) : null}

      {rsvp && hasRsvpEvents && rsvp.submittedAt ? (
        <section aria-labelledby="eure-antwort" className="py-16 sm:py-20">
          <Container size="reading">
            <SectionTitle id="eure-antwort" eyebrow="Zusage" title="Eure Antwort" />
            <Card className="mt-8">
              <RsvpSummary items={summarizeRsvp(rsvp)} />
              {!closed ? (
                <div className="mt-6">
                  <Button href="/zusage" variant="secondary">
                    Antwort ändern
                  </Button>
                </div>
              ) : null}
            </Card>
          </Container>
        </section>
      ) : null}

      {program.length > 0 ? (
        <ProgramSection program={program} viewer={viewer} />
      ) : null}

      {posts.length > 0 ? (
        <section aria-labelledby="neuigkeiten" className="py-16 sm:py-20">
          <Container>
            <SectionTitle id="neuigkeiten" eyebrow="Blog" title="Neuigkeiten" />
            <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {posts.map((p) => (
                <li key={p.slug} className="flex">
                  <PostCard
                    className="w-full"
                    title={p.title}
                    href={`/blog/${p.slug}`}
                    excerpt={p.excerpt ?? undefined}
                    date={p.publishedAt}
                    headingLevel={3}
                  />
                </li>
              ))}
            </ul>
            <div className="mt-10 flex justify-center">
              <Button href="/blog" variant="secondary">
                Alle Beiträge
              </Button>
            </div>
          </Container>
        </section>
      ) : null}
    </>
  );
}

function ProgramSection({ program, viewer }: { program: Awaited<ReturnType<typeof getProgramForViewer>>; viewer: Viewer }) {
  const multiDay = new Set(program.map((e) => e.startsAt.slice(0, 10))).size > 1;
  return (
    <section aria-labelledby="programm" className="border-t border-line py-16 sm:py-20">
      <Container size="reading">
        <SectionTitle
          id="programm"
          eyebrow="Ablauf"
          title={viewer.kind === "guest" ? "Euer Programm" : "Programm"}
          subtitle={viewer.kind === "guest" ? "Zu diesen Programmpunkten seid ihr eingeladen." : undefined}
        />
        <ul className="mt-10 flex flex-col gap-5">
          {program.map((e) => (
            <li key={e.id}>
              <EventCard
                title={e.title}
                start={e.startsAt}
                end={e.endsAt ?? undefined}
                location={e.locationName ?? undefined}
                address={e.address ?? undefined}
                description={e.description ? <Markdown>{e.description}</Markdown> : undefined}
                mapHref={mapsHref(e.address ?? e.locationName)}
                showDate={multiDay}
              />
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
