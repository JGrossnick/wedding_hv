import { PublicShell } from "@/components/content/PublicShell";
import { Button, Card, FloralSprig } from "@/components/ui";

/** 404 – ohne Daten aus der DB (gilt auch für gesperrte Seiten wie /admin/setup). */
export default function NotFound() {
  return (
    <PublicShell>
      <Card padding="lg" className="w-full max-w-lg text-center">
        <FloralSprig className="mx-auto w-28" />
        <h1 className="mt-4 font-serif text-3xl font-medium text-ink sm:text-4xl">Seite nicht gefunden</h1>
        <p className="mt-3 text-base text-ink-muted">Diese Seite gibt es leider nicht (mehr).</p>
        <div className="mt-8">
          <Button href="/">Zur Startseite</Button>
        </div>
      </Card>
    </PublicShell>
  );
}
