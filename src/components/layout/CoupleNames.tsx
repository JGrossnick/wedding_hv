import { Fragment } from "react";
import { cn } from "@/components/ui/cn";

type CoupleNamesProps = {
  /** Namen aus den Einstellungen, z. B. „Viviane & Hannes“ (Trenner: &, und, ♡). */
  names: string;
  /** `script` = Schreibschrift wie auf der Karte (nur große Größen!), `serif` = Antiqua. */
  variant?: "script" | "serif";
  className?: string;
};

/**
 * Namen des Paares; der Trenner wird – wie auf der Einladungskarte – als
 * feines Outline-Herz dargestellt und für Screenreader als „und“ vorgelesen.
 */
export function CoupleNames({ names, variant = "script", className }: CoupleNamesProps) {
  const parts = names.split(/\s+(?:&|und|♡)\s+/);
  return (
    <span className={cn(variant === "script" ? "font-script font-normal" : "font-serif font-medium", className)}>
      {parts.map((part, i) =>
        i === 0 ? (
          <Fragment key={i}>{part}</Fragment>
        ) : (
          // Herz und folgender Name bleiben zusammen, damit beim Umbruch
          // „Viviane / ♡ Hannes“ entsteht und das Herz nie allein am Zeilenende steht.
          <Fragment key={i}>
            {" "}
            <span className="whitespace-nowrap">
              <HeartOutline className={variant === "script" ? "mr-[0.22em] ml-[0.12em] h-[0.6em]" : "mr-[0.3em] h-[0.55em]"} />
              <span className="sr-only">und </span>
              {part}
            </span>
          </Fragment>
        ),
      )}
    </span>
  );
}

function HeartOutline({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 22"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
      className={cn("inline-block w-auto align-[0.02em]", className)}
    >
      <path d="M12 20.5S2 14.2 2 7.4A5 5 0 0112 5a5 5 0 0110 2.4c0 6.8-10 13.1-10 13.1z" />
    </svg>
  );
}
