// TEMPORÄR – mit dem ganzen Ordner vor dem Release löschen.
// Die Vorschau ist auf der Live-Seite (Production) nicht erreichbar.
import { notFound } from "next/navigation";

export default function DesignsystemLayout({ children }: LayoutProps<"/designsystem">) {
  if (process.env.VERCEL_ENV === "production") notFound();
  return children;
}
