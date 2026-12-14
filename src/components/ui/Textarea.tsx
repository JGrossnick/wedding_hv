import type { Ref, TextareaHTMLAttributes } from "react";
import { cn } from "./cn";
import { controlClasses } from "./formStyles";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean; ref?: Ref<HTMLTextAreaElement> };

/** Mehrzeiliges Textfeld (z. B. Nachricht an das Brautpaar). */
export function Textarea({ invalid, className, rows = 4, ...rest }: TextareaProps) {
  return (
    <textarea
      rows={rows}
      aria-invalid={invalid || rest["aria-invalid"] || undefined}
      className={controlClasses(invalid, cn("min-h-28 resize-y leading-relaxed read-only:bg-surface-muted", className))}
      {...rest}
    />
  );
}
