import { useId, type ReactNode } from "react";
import { cn } from "./cn";
import { FieldError } from "./Field";

export type RadioOption = {
  value: string;
  label: ReactNode;
  /** Zusatzzeile unter dem Label. */
  description?: ReactNode;
  /** Dekoratives Icon links neben dem Text. */
  icon?: ReactNode;
  disabled?: boolean;
};

export type RadioGroupProps = {
  /** Name des Formularfelds. */
  name: string;
  /** Frage/Überschrift der Gruppe (wird als `<legend>` ausgegeben). */
  legend: ReactNode;
  /** Legende nur für Screenreader, wenn darüber schon eine sichtbare Überschrift steht. */
  hideLegend?: boolean;
  options: RadioOption[];
  defaultValue?: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  /** `horizontal`: Optionen ab Tablet nebeneinander (z. B. „Ich komme“ / „Ich komme nicht“). */
  orientation?: "vertical" | "horizontal";
  className?: string;
};

/**
 * Gruppe großer, gut klickbarer Auswahl-Karten (native Radio-Buttons,
 * Pfeiltasten-Navigation inklusive). Gedacht u. a. für Zu-/Absagen.
 */
export function RadioGroup({
  name,
  legend,
  hideLegend,
  options,
  defaultValue,
  hint,
  error,
  required,
  disabled,
  orientation = "vertical",
  className,
}: RadioGroupProps) {
  const groupId = useId();
  const hintId = hint ? `${groupId}-hint` : undefined;
  const errorId = error ? `${groupId}-error` : undefined;

  return (
    <fieldset
      className={cn("flex flex-col gap-3", className)}
      aria-describedby={cn(hintId, errorId) || undefined}
      disabled={disabled}
    >
      <legend
        className={cn(hideLegend ? "sr-only" : "mb-1 text-base font-semibold text-ink")}
      >
        {legend}
      </legend>
      {hint ? (
        <p id={hintId} className="-mt-2 text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      <div
        className={cn(
          "grid gap-3",
          orientation === "horizontal" && "sm:auto-cols-fr sm:grid-flow-col",
        )}
      >
        {options.map((option) => {
          const optionId = `${groupId}-${option.value}`;
          const descId = option.description ? `${optionId}-desc` : undefined;
          return (
            <label
              key={option.value}
              htmlFor={optionId}
              className={cn(
                "group relative flex min-h-14 cursor-pointer items-center gap-4 rounded-lg border bg-surface px-5 py-4",
                "transition-[border-color,background-color,box-shadow] duration-200 ease-gentle",
                "hover:border-accent",
                "has-checked:border-accent has-checked:bg-accent-soft has-checked:shadow-[inset_0_0_0_1px_var(--color-accent)]",
                "has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-focus",
                "has-disabled:cursor-not-allowed has-disabled:opacity-60",
                error ? "border-danger" : "border-line-strong",
              )}
            >
              <input
                id={optionId}
                type="radio"
                name={name}
                value={option.value}
                defaultChecked={defaultValue === option.value}
                disabled={option.disabled}
                required={required}
                aria-describedby={descId}
                className="peer size-6 shrink-0 cursor-pointer accent-accent focus-visible:outline-none"
              />
              {option.icon ? (
                <span className="shrink-0 text-accent" aria-hidden="true">
                  {option.icon}
                </span>
              ) : null}
              <span className="flex min-w-0 flex-col">
                <span className="text-lg leading-snug font-semibold text-ink">{option.label}</span>
                {option.description ? (
                  <span id={descId} className="text-sm text-ink-muted">
                    {option.description}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
      <FieldError id={errorId}>{error}</FieldError>
    </fieldset>
  );
}
