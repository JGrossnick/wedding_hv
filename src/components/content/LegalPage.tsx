import Link from "next/link";
import { Markdown } from "@/components/content/Markdown";
import { Card } from "@/components/ui/Card";
import { Heading } from "@/components/ui/Heading";
import { getPublicPage } from "@/lib/content";

/** Datenschutz/Impressum – öffentlich (A1), Text aus der Tabelle `pages`. */
export async function LegalPage({ slug, fallbackTitle }: { slug: "datenschutz" | "impressum"; fallbackTitle: string }) {
  const page = await getPublicPage(slug);
  return (
    <Card padding="lg" className="w-full min-w-0 max-w-reading">
      <Heading level={1}>{page?.title ?? fallbackTitle}</Heading>
      <div className="mt-8">
        {page?.bodyMd.trim() ? (
          <Markdown>{page.bodyMd}</Markdown>
        ) : (
          <p className="text-ink-muted">Der Text folgt in Kürze.</p>
        )}
      </div>
      <p className="mt-10 border-t border-line pt-6">
        <Link href="/" className="prose-link inline-flex min-h-11 items-center">
          ← Zur Startseite
        </Link>
      </p>
    </Card>
  );
}
