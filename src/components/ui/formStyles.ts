import { cn } from "./cn";

/** Gemeinsame Optik für Textfelder, Textareas und Selects. */
export function controlClasses(invalid?: boolean, className?: string) {
  return cn(
    "block w-full min-h-12 rounded-md border bg-surface px-4 py-2.5 text-base text-ink",
    "placeholder:text-ink-muted/80 transition-colors duration-150",
    "hover:border-ink focus-visible:border-accent",
    "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-muted",
    invalid ? "border-danger border-2" : "border-line-strong",
    className,
  );
}
