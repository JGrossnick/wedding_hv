"use client";
/**
 * Knopf mit Bestätigungsdialog (natives `<dialog>`: Fokusfalle, Escape schließt, Fokus kehrt
 * zurück). Die eigentliche Prüfung macht die Server Action – der Dialog ist nur Komfort.
 */
import { useId, useRef, type ReactNode } from "react";
import { Button, type ButtonVariant } from "@/components/ui";
import { FormStatus } from "./FormStatus";
import { useFormAction, type FormAction } from "./useFormAction";

type ConfirmActionProps = {
  action: FormAction;
  /** Versteckte Felder (z. B. `{ id: "12" }`). */
  fields?: Record<string, string | number>;
  /** Beschriftung des auslösenden Knopfs. */
  label: ReactNode;
  icon?: ReactNode;
  variant?: ButtonVariant;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  confirmVariant?: ButtonVariant;
  className?: string;
};

export function ConfirmAction({
  action,
  fields = {},
  label,
  icon,
  variant = "secondary",
  title,
  description,
  confirmLabel,
  confirmVariant = "danger",
  className,
}: ConfirmActionProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const { state, pending, onSubmit, statusRef } = useFormAction(action, {
    onSuccess: () => dialogRef.current?.close(),
  });

  return (
    <div className={className}>
      <Button variant={variant} icon={icon} onClick={() => dialogRef.current?.showModal()}>
        {label}
      </Button>
      {state.status !== "error" ? <FormStatus state={state} statusRef={statusRef} className="mt-3" /> : null}
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-6 text-ink shadow-raised backdrop:bg-ink/40 sm:p-8"
      >
        <h2 id={titleId} className="font-serif text-2xl font-medium">
          {title}
        </h2>
        <div id={descId} className="mt-3 text-base text-ink">
          {description}
        </div>
        {state.status === "error" ? <FormStatus state={state} statusRef={statusRef} className="mt-4" /> : null}
        <form onSubmit={onSubmit} className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <Button variant="ghost" onClick={() => dialogRef.current?.close()}>
            Abbrechen
          </Button>
          <Button type="submit" variant={confirmVariant} loading={pending} loadingLabel="Wird ausgeführt …">
            {confirmLabel}
          </Button>
        </form>
      </dialog>
    </div>
  );
}
