import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminLoginForm } from "@/components/auth/AdminLoginForm";
import { PublicShell } from "@/components/content/PublicShell";
import { getSession } from "@/lib/dal";

export const metadata: Metadata = { title: "Verwaltung – Anmelden" };

export default function AdminLoginPage() {
  return (
    <PublicShell>
      {/* Das Formular steht außerhalb der Suspense-Grenze, damit es beim Nachladen
          der Sitzungsprüfung nicht neu eingehängt wird (Fehlermeldung bliebe sonst weg). */}
      <Suspense fallback={null}>
        <RedirectIfAdmin />
      </Suspense>
      <AdminLoginForm />
    </PublicShell>
  );
}

async function RedirectIfAdmin() {
  const viewer = await getSession();
  if (viewer?.kind === "admin") redirect("/admin");
  return null;
}
