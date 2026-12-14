import type { SelectHTMLAttributes } from "react";
import { cn } from "./cn";
import { controlClasses } from "./formStyles";
import { ChevronDownIcon } from "./icons";

export type SelectOption = { value: string; label: string; disabled?: boolean };

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> & {
  options: SelectOption[];
  /** Erste, leere Auswahl, z. B. „Bitte wählen“. */
  placeholder?: string;
  invalid?: boolean;
};

/** Natives Auswahlfeld (beste Bedienbarkeit auf Handys) im Design der Textfelder. */
export function Select({ options, placeholder, invalid, className, ...rest }: SelectProps) {
  return (
    <div className="relative">
      <select
        aria-invalid={invalid || rest["aria-invalid"] || undefined}
        className={controlClasses(invalid, cn("appearance-none pr-12", className))}
        {...rest}
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDownIcon
        size={20}
        className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-ink-muted"
      />
    </div>
  );
}
