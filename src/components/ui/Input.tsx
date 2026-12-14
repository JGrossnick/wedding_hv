import type { InputHTMLAttributes } from "react";
import { cn } from "./cn";
import { controlClasses } from "./formStyles";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Rote Umrandung + `aria-invalid`. Bei Nutzung in `Field` automatisch gesetzt. */
  invalid?: boolean;
};

/** Einzeiliges Textfeld. Immer mit `Field` (Label!) verwenden. */
export function Input({ invalid, className, type = "text", ...rest }: InputProps) {
  return (
    <input
      type={type}
      aria-invalid={invalid || rest["aria-invalid"] || undefined}
      className={controlClasses(invalid, cn("read-only:bg-surface-muted", className))}
      {...rest}
    />
  );
}
