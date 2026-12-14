/**
 * Sicheres Markdown (SECURITY.md §11) – nur in Server Components verwenden.
 * - react-markdown erzeugt React-Elemente (kein dangerouslySetInnerHTML), OHNE rehype-raw.
 * - Rohes HTML wird komplett verworfen (`skipHtml`).
 * - Links nur https:, mailto: und interne Pfade; Bilder nur aus /api/fotos/<id>.
 * - Überschriften starten bei h2 (die Seite hat ihr eigenes h1).
 */
import Link from "next/link";
import type { ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { cn } from "@/components/ui/cn";

const INTERNAL = /^\/(?!\/)[A-Za-z0-9\-/_#?=&.]*$/;
const PHOTO = /^\/api\/fotos\/\d{1,10}(\/thumb)?$/;

/** Erlaubte URLs; alles andere wird zu "" (Link ohne Ziel bzw. Bild wird verworfen). */
export function safeMarkdownUrl(url: string, key: string): string {
  const value = url.trim();
  if (key === "src") return PHOTO.test(value) ? value : "";
  if (value.startsWith("#") && /^#[\w-]*$/.test(value)) return value;
  if (INTERNAL.test(value)) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "mailto:") return parsed.toString();
  } catch {
    // ungültige URL
  }
  return "";
}

const components: Components = {
  h1: ({ children }) => <h2 className="mt-10 mb-4 font-serif text-3xl font-medium text-ink first:mt-0">{children}</h2>,
  h2: ({ children }) => <h2 className="mt-10 mb-4 font-serif text-3xl font-medium text-ink first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-8 mb-3 font-serif text-2xl font-medium text-ink first:mt-0">{children}</h3>,
  h4: ({ children }) => <h4 className="mt-6 mb-2 text-lg font-semibold text-ink">{children}</h4>,
  h5: ({ children }) => <h4 className="mt-6 mb-2 text-lg font-semibold text-ink">{children}</h4>,
  h6: ({ children }) => <h4 className="mt-6 mb-2 text-lg font-semibold text-ink">{children}</h4>,
  p: ({ children }) => <p className="my-4 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-4 list-disc space-y-2 pl-6 marker:text-accent">{children}</ul>,
  ol: ({ children }) => <ol className="my-4 list-decimal space-y-2 pl-6 marker:text-accent">{children}</ol>,
  blockquote: ({ children }) => (
    <blockquote className="my-6 border-l-4 border-blush-deep pl-5 font-serif text-xl text-ink-muted italic">{children}</blockquote>
  ),
  hr: () => <hr className="my-10 border-line" />,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  code: ({ children }) => <code className="rounded-sm bg-surface-muted px-1.5 py-0.5 text-[0.95em]">{children}</code>,
  pre: ({ children }) => <pre className="my-4 overflow-x-auto rounded-md bg-surface-muted p-4 text-sm">{children}</pre>,
  a: ({ href, children }) => {
    if (!href) return <span>{children}</span>;
    if (href.startsWith("/") || href.startsWith("#")) return <Link href={href}>{children}</Link>;
    if (href.startsWith("mailto:")) return <a href={href}>{children}</a>;
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
        <span className="sr-only"> (öffnet in neuem Tab)</span>
      </a>
    );
  },
  img: ({ src, alt }) =>
    typeof src === "string" && src ? (
      // Eigene, geschützte Foto-Route; kein Optimierer (kennt das Sitzungs-Cookie nicht).
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt ?? ""} loading="lazy" className="my-6 h-auto max-w-full rounded-lg" />
    ) : null,
};

export function Markdown({ children, className }: { children: string; className?: string }): ReactNode {
  return (
    <div className={cn("prose-content text-base leading-relaxed text-ink", className)}>
      <ReactMarkdown skipHtml urlTransform={safeMarkdownUrl} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
