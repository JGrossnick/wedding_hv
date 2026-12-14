"use server";
/**
 * Markdown-Vorschau für Editoren: wird SERVERSEITIG mit derselben sicheren Komponente wie
 * die echte Seite gerendert (kein Markdown-Parser im Client-Bundle, SECURITY.md §11).
 */
import type { ReactNode } from "react";
import { Markdown } from "@/components/content/Markdown";
import { requireViewer } from "@/lib/dal";

const MAX = 50_000;

export async function previewMarkdown(body: string): Promise<ReactNode> {
  const viewer = await requireViewer();
  // Nur Admins und Gäste mit Schreibrecht brauchen eine Vorschau.
  if (viewer.kind === "guest" && !viewer.canPost) return null;
  if (typeof body !== "string") return null;
  const text = body.slice(0, MAX);
  if (!text.trim()) return <p className="text-ink-muted">Noch kein Text.</p>;
  return <Markdown>{text}</Markdown>;
}
