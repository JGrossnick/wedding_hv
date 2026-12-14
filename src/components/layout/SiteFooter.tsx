import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { FloralSprig } from "@/components/ui/Floral";
import { CoupleNames } from "./CoupleNames";

export type SiteFooterProps = {
  /** Optional: Namen des Paares als Abschluss (z. B. auf der Gästeseite). */
  coupleNames?: string;
  /** Optional: Datum als vorformatierter Text, z. B. „18.09.2027“. */
  dateLabel?: string;
};

/** Fußbereich mit Links zu Datenschutz und Impressum (auf jeder Seite erreichbar). */
export function SiteFooter({ coupleNames, dateLabel }: SiteFooterProps) {
  return (
    <footer className="mt-auto border-t border-line bg-bg">
      <Container className="flex flex-col items-center gap-4 py-10 text-center">
        <FloralSprig className="w-28" />
        {coupleNames ? (
          <p className="text-accent">
            <CoupleNames names={coupleNames} className="text-4xl" />
          </p>
        ) : null}
        {dateLabel ? <p className="font-serif text-xl text-accent lining-nums">{dateLabel}</p> : null}
        <nav aria-label="Rechtliches">
          <ul className="flex flex-wrap justify-center gap-x-2">
            <li>
              <Link href="/datenschutz" className="inline-flex min-h-11 items-center px-3 text-sm text-ink-muted underline-offset-4 hover:text-accent hover:underline">
                Datenschutz
              </Link>
            </li>
            <li>
              <Link href="/impressum" className="inline-flex min-h-11 items-center px-3 text-sm text-ink-muted underline-offset-4 hover:text-accent hover:underline">
                Impressum
              </Link>
            </li>
          </ul>
        </nav>
      </Container>
    </footer>
  );
}
