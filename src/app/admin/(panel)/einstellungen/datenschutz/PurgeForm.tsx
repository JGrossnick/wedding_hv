"use client";
import { FormStatus, useFormAction, type FormAction } from "@/components/forms";
import { Button, Checkbox, Field, FieldError, Input } from "@/components/ui";

/** Löschformular mit doppelter Bestätigung (Häkchen + Wort „LÖSCHEN“). */
export function PurgeForm({ action, buttonLabel, idPrefix }: { action: FormAction; buttonLabel: string; idPrefix: string }) {
  const { state, dispatch, onSubmit, statusRef, errors, pending } = useFormAction(action);
  return (
    <form action={dispatch} onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <FormStatus state={state} statusRef={statusRef} />
      <div>
        <Checkbox
          id={`${idPrefix}-backup`}
          name="backup"
          label="Ich habe vorher die komplette Sicherung (backup.json) heruntergeladen."
          invalid={Boolean(errors.backup)}
          aria-describedby={errors.backup ? `${idPrefix}-backup-error` : undefined}
        />
        {errors.backup ? <FieldError id={`${idPrefix}-backup-error`}>{errors.backup}</FieldError> : null}
      </div>
      <Field
        id={`${idPrefix}-confirm`}
        label="Zur Bestätigung „LÖSCHEN“ eintippen"
        hint="Das Löschen kann nicht rückgängig gemacht werden."
        error={errors.confirm}
        required
      >
        {({ invalid, ...p }) => (
          <Input {...p} invalid={invalid} name="confirm" autoComplete="off" spellCheck={false} maxLength={20} className="max-w-xs" />
        )}
      </Field>
      <div>
        <Button type="submit" variant="danger" loading={pending} loadingLabel="Wird gelöscht …">
          {buttonLabel}
        </Button>
      </div>
    </form>
  );
}
