import { cn } from "./cn";
import { FloralSprig } from "./Floral";

type DividerProps = {
  /** `line` = feine Linie, `floral` = Linien mit Blüten-Zweig in der Mitte. */
  variant?: "line" | "floral";
  className?: string;
};

/** Rein dekorative Trennung von Abschnitten (für Screenreader ausgeblendet). */
export function Divider({ variant = "line", className }: DividerProps) {
  if (variant === "line") {
    return <hr aria-hidden="true" className={cn("border-0 border-t border-line", className)} />;
  }
  return (
    <div aria-hidden="true" className={cn("flex items-center justify-center gap-3", className)}>
      <span className="h-px w-full max-w-28 bg-linear-to-l from-blush-deep to-transparent" />
      <FloralSprig className="w-36" />
      <span className="h-px w-full max-w-28 bg-linear-to-r from-blush-deep to-transparent" />
    </div>
  );
}
