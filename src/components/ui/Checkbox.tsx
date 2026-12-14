import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: ReactNode;
  /** Zusatztext unter dem Label (wird per aria-describedby verknüpft). */
  description?: ReactNode;
  invalid?: boolean;
};

/** Große Checkbox; die ganze Zeile inkl. Text ist klickbar (≥ 44 px hoch). */
export function Checkbox({ label, description, invalid, className, id, ...rest }: CheckboxProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const descId = description ? `${inputId}-desc` : undefined;
  return (
    <div className={className}>
      <label
        htmlFor={inputId}
        className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-base leading-snug text-ink"
      >
        <input
          id={inputId}
          type="checkbox"
          aria-describedby={cn(descId, rest["aria-describedby"]) || undefined}
          aria-invalid={invalid || undefined}
          className={cn(
            "mt-px size-6 shrink-0 cursor-pointer accent-accent",
            invalid && "outline-2 outline-offset-2 outline-danger",
          )}
          {...rest}
        />
        <span className="pt-0.5">{label}</span>
      </label>
      {description ? (
        <p id={descId} className="-mt-1 pl-9 text-sm text-ink-muted">
          {description}
        </p>
      ) : null}
    </div>
  );
}
