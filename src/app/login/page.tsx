import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { PublicShell } from "@/components/content/PublicShell";
import { Card } from "@/components/ui";
import { Skeleton, SkeletonText } from "@/components/ui/Skeleton";
import { getSession } from "@/lib/dal";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Anmelden" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <PublicShell>
      {/* Kein Formular als Fallback: sonst könnte man in ein Formular tippen, das beim
          Nachladen ersetzt wird (Eingabe und Fehlermeldung gingen verloren). */}
      <Suspense fallback={<LoginSkeleton />}>
        <LoginGate searchParams={searchParams} />
      </Suspense>
    </PublicShell>
  );
}

async function LoginGate({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  // Schon angemeldet? Dann direkt weiter.
  const viewer = await getSession();
  if (viewer) redirect(viewer.kind === "admin" ? "/admin" : "/");
  const { next } = await searchParams;
  return <LoginForm next={safeNextPath(Array.isArray(next) ? next[0] : next)} />;
}

function LoginSkeleton() {
  return (
    <Card padding="lg" className="w-full max-w-lg">
      <p role="status" className="sr-only">
        Anmeldung wird geladen …
      </p>
      <div className="flex flex-col items-center gap-4">
        <Skeleton className="h-10 w-56" />
        <SkeletonText lines={2} className="w-full" />
        <Skeleton className="mt-4 h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    </Card>
  );
}
