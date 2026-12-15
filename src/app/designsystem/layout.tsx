// TEMPORÄR – mit dem ganzen Ordner vor dem Release löschen.
// Nur in `next dev` erreichbar: Jeder Production-Build (auch Vercel-Preview, lokales `next start`)
// liefert 404 – die Vorschau enthält Demo-Inhalte mit den Namen des Paares (Audit Phase 3, F3).
import { notFound } from "next/navigation";
import { isDesignsystemEnabled } from "@/lib/designsystem";

export default function DesignsystemLayout({ children }: LayoutProps<"/designsystem">) {
  if (!isDesignsystemEnabled()) notFound();
  return children;
}
