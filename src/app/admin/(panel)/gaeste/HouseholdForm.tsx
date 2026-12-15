"use client";
import { Fragment } from "react";
import { FormStatus, useFormAction, type FormAction } from "@/components/forms";
import { Button, Card, Checkbox, Field, Heading, Input, Textarea } from "@/components/ui";

export type HouseholdFormValues = {
  id?: number;
  version?: number;
  displayName: string;
  notes: string;
  canPost: boolean;
  canUpload: boolean;
  maxCompanions: number;
  childrenAllowed: boolean;
  eventIds: number[];
};

type EventOption = { id: number; title: string; dateLabel: string; rsvpEnabled: boolean };

/** Haushalt anlegen bzw. bearbeiten (Name, Rechte, Begleitung, Einladungen). */
export function HouseholdForm({
  action,
  values,
  events,
  submitLabel,
}: {
  action: FormAction;
  values: HouseholdFormValues;
  events: EventOption[];
  submitLabel: string;
}) {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(action);
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <FormStatus state={state} statusRef={statusRef} />
      {/* Nach Speichern/Konflikt lädt der Server den neuen Stand: nur die FELDER neu aufbauen
          (key = Version), nicht das ganze Formular – sonst verschwände die Erfolgs-/Konfliktmeldung. */}
      <Fragment key={values.version ?? "neu"}>
        {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
        {values.version ? <input type="hidden" name="version" value={values.version} /> : null}
        <Card className="flex flex-col gap-6">
          <Field
            label="Name der Einladung"
            hint="So wird der Haushalt angesprochen, z. B. „Familie Müller“ oder „Anna & Ben“."
            error={errors.displayName}
          >
            {(p) => <Input {...p} name="displayName" defaultValue={values.displayName} maxLength={120} autoComplete="off" />}
          </Field>
          <Field label="Interne Notiz" optional hint="Nur für Admins sichtbar." error={errors.notes}>
            {(p) => <Textarea {...p} name="notes" defaultValue={values.notes} maxLength={1000} rows={3} />}
          </Field>
        </Card>

        <Card className="flex flex-col gap-4">
          <Heading level={2} size="sm">
            Begleitung und Kinder
          </Heading>
          <Field
            label="Zusätzliche Begleitpersonen"
            hint="Wie viele Personen darf der Haushalt im Zusageformular selbst ergänzen? 0 = keine."
            error={errors.maxCompanions}
            className="max-w-xs"
          >
            {(p) => <Input {...p} name="maxCompanions" type="number" inputMode="numeric" min={0} max={20} defaultValue={values.maxCompanions} />}
          </Field>
          <Checkbox name="childrenAllowed" label="Kinder dürfen selbst eingetragen werden" defaultChecked={values.childrenAllowed} />
        </Card>

        <Card className="flex flex-col gap-2">
          <Heading level={2} size="sm">
            Zusatzrechte
          </Heading>
          <Checkbox name="canPost" label="Darf Blogbeiträge schreiben" defaultChecked={values.canPost} />
          <Checkbox name="canUpload" label="Darf Fotos hochladen" defaultChecked={values.canUpload} />
        </Card>

        <Card>
          <fieldset className="flex flex-col gap-1">
            <legend className="font-serif text-xl font-medium text-ink sm:text-2xl">Eingeladen zu</legend>
            <p className="mb-2 text-sm text-ink-muted">
              Wird eine Einladung entfernt, werden die Antworten des Haushalts zu diesem Programmpunkt gelöscht.
            </p>
            {events.length === 0 ? (
              <p className="text-base text-ink-muted">Noch keine Programmpunkte angelegt.</p>
            ) : (
              events.map((e) => (
                <Checkbox
                  key={e.id}
                  name="events"
                  value={String(e.id)}
                  defaultChecked={values.eventIds.includes(e.id)}
                  label={e.title}
                  description={`${e.dateLabel}${e.rsvpEnabled ? "" : " · ohne Zusage (nur Info)"}`}
                />
              ))
            )}
            {errors.eventIds ? <p className="text-sm font-semibold text-danger">{errors.eventIds}</p> : null}
          </fieldset>
        </Card>
      </Fragment>

      <div>
        <Button type="submit" loading={pending} loadingLabel="Wird gespeichert …">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
