import { useId, type ReactNode } from "react";
import { cn } from "./cn";
import { AlertIcon } from "./icons";

/** Props, die `Field` an das eigentliche Eingabeelement weiterreicht. */
export type FieldControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  invalid: boolean;
  required?: boolean;
};

export type FieldProps = {
  label: ReactNode;
  /** Hilfetext unter dem Label (z. B. Format-Hinweis). */
  hint?: ReactNode;
  /** Fehlermeldung; setzt `aria-invalid` und verknüpft sie per `aria-describedby`. */
  error?: ReactNode;
  /** Kennzeichnet das Feld sichtbar als „optional“ (freundlicher als Sternchen). */
  optional?: boolean;
  /** Pflichtfeld – wird als `required` an das Eingabeelement durchgereicht. */
  required?: boolean;
  /** Eigene ID; sonst automatisch erzeugt. */
  id?: string;
  className?: string;
  /** Render-Funktion: bekommt id/aria-Attribute für das Eingabeelement. */
  children: (control: FieldControlProps) => ReactNode;
};

/**
 * Beschriftetes Formularfeld: Label, Hilfetext, Fehlertext.
 *
 * @example
 * <Field label="Allergien" hint="z. B. Nüsse, Laktose" error={errors.allergies}>
 *   {(p) => <Input name="allergies" {...p} />}
 * </Field>
 */
export function Field({ label, hint, error, optional, required, id, className, children }: FieldProps) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = cn(hintId, errorId) || undefined;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={controlId} className="text-base font-semibold text-ink">
        {label}
        {optional ? <span className="ml-2 font-normal text-ink-muted">(optional)</span> : null}
      </label>
      {hint ? (
        <p id={hintId} className="-mt-1 text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      {children({
        id: controlId,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : undefined,
        invalid: Boolean(error),
        required,
      })}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

/** Fehlertext eines Feldes (auch einzeln nutzbar, z. B. in RadioGroup). */
export function FieldError({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className="flex items-start gap-2 text-sm font-semibold text-danger">
      <AlertIcon size={20} className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}
