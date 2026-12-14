"use client";
import { FormStatus, useFormAction, type FormAction } from "@/components/forms";
import { Button, Checkbox, Field, Input, Textarea } from "@/components/ui";

export type EventFormValues = {
  id?: number;
  title: string;
  startsAt: string;
  endsAt: string;
  locationName: string;
  address: string;
  description: string;
  rsvpEnabled: boolean;
};

export function EventForm({ action, values, submitLabel, resetOnSuccess = false }: { action: FormAction; values: EventFormValues; submitLabel: string; resetOnSuccess?: boolean }) {
  const prefix = values.id ? `ev${values.id}` : "evnew";
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(action, {
    onSuccess: () => {
      if (resetOnSuccess) (document.getElementById(`${prefix}-form`) as HTMLFormElement | null)?.reset();
    },
  });
  return (
    <form id={`${prefix}-form`} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormStatus state={state} statusRef={statusRef} />
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
      <Field label="Titel" error={errors.title} id={`${prefix}-title`}>
        {(p) => <Input {...p} name="title" defaultValue={values.title} maxLength={120} />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Beginn" hint="Ortszeit Deutschland" error={errors.startsAt} id={`${prefix}-start`}>
          {(p) => <Input {...p} name="startsAt" type="datetime-local" defaultValue={values.startsAt} />}
        </Field>
        <Field label="Ende" optional error={errors.endsAt} id={`${prefix}-end`}>
          {(p) => <Input {...p} name="endsAt" type="datetime-local" defaultValue={values.endsAt} />}
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Ort" optional error={errors.locationName} id={`${prefix}-loc`}>
          {(p) => <Input {...p} name="locationName" defaultValue={values.locationName} maxLength={120} />}
        </Field>
        <Field label="Adresse" optional hint="Für den Link „In Karten-App öffnen“" error={errors.address} id={`${prefix}-addr`}>
          {(p) => <Input {...p} name="address" defaultValue={values.address} maxLength={200} />}
        </Field>
      </div>
      <Field label="Beschreibung" optional hint="Markdown möglich, z. B. **fett**" error={errors.description} id={`${prefix}-desc`}>
        {(p) => <Textarea {...p} name="description" defaultValue={values.description} maxLength={4000} rows={3} />}
      </Field>
      <Checkbox
        name="rsvpEnabled"
        id={`${prefix}-rsvp`}
        defaultChecked={values.rsvpEnabled}
        label="Gäste geben für diesen Programmpunkt eine Zusage ab"
        description="Ohne Haken erscheint der Punkt nur im Ablauf (z. B. Sektempfang)."
      />
      <div>
        <Button type="submit" loading={pending} loadingLabel="Wird gespeichert …">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
