"use client";
import { ConfirmAction, FormStatus, useFormAction, type FormAction } from "@/components/forms";
import { Badge, Button, Card, Checkbox, Field, Input, PlusIcon, Select, TrashIcon } from "@/components/ui";
import type { Diet } from "@/db/schema";
import { DIET_SELECT_OPTIONS } from "@/lib/rsvp/types";

export type GuestValues = {
  id: number;
  firstName: string;
  lastName: string;
  isChild: boolean;
  isCompanion: boolean;
  addedByHousehold: boolean;
  diet: Diet;
};

type Actions = { add: FormAction; update: FormAction; remove: FormAction };

/** Personen eines Haushalts: bearbeiten, entfernen, neu anlegen. */
export function GuestForms({ householdId, guests, actions }: { householdId: number; guests: GuestValues[]; actions: Actions }) {
  return (
    <div className="flex flex-col gap-4">
      {guests.length === 0 ? <p className="text-base text-ink-muted">Noch keine Personen eingetragen.</p> : null}
      <ul className="flex flex-col gap-4">
        {guests.map((g) => (
          <li key={g.id}>
            <GuestEditor householdId={householdId} guest={g} actions={actions} />
          </li>
        ))}
      </ul>
      <NewGuest householdId={householdId} action={actions.add} />
    </div>
  );
}

function GuestFields({ prefix, values, errors }: { prefix: string; values?: Partial<GuestValues>; errors: Record<string, string> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Vorname" error={errors.firstName} id={`${prefix}-first`}>
        {(p) => <Input {...p} name="firstName" defaultValue={values?.firstName ?? ""} maxLength={60} autoComplete="off" />}
      </Field>
      <Field label="Nachname" optional error={errors.lastName} id={`${prefix}-last`}>
        {(p) => <Input {...p} name="lastName" defaultValue={values?.lastName ?? ""} maxLength={60} autoComplete="off" />}
      </Field>
      <Field label="Essen" error={errors.diet} id={`${prefix}-diet`}>
        {(p) => <Select {...p} name="diet" defaultValue={values?.diet ?? "standard"} options={DIET_SELECT_OPTIONS} />}
      </Field>
      <div className="flex flex-col justify-end">
        <Checkbox name="isChild" label="Kind" defaultChecked={values?.isChild ?? false} id={`${prefix}-child`} />
        <Checkbox name="isCompanion" label="Begleitperson" defaultChecked={values?.isCompanion ?? false} id={`${prefix}-comp`} />
      </div>
    </div>
  );
}

function GuestEditor({ householdId, guest, actions }: { householdId: number; guest: GuestValues; actions: Actions }) {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(actions.update);
  const name = [guest.firstName, guest.lastName].filter(Boolean).join(" ");
  return (
    <Card tone="muted" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-lg font-semibold text-ink">{name}</p>
        {guest.addedByHousehold ? <Badge tone="accent">vom Haushalt ergänzt</Badge> : null}
      </div>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4" aria-label={`${name} bearbeiten`}>
        <FormStatus state={state} statusRef={statusRef} />
        <input type="hidden" name="householdId" value={householdId} />
        <input type="hidden" name="guestId" value={guest.id} />
        {/* Neuer Stand vom Server → nur die Felder neu aufbauen; die Meldung bleibt stehen. */}
        <GuestFields
          key={`${guest.firstName}-${guest.lastName}-${guest.diet}-${guest.isChild}-${guest.isCompanion}`}
          prefix={`g${guest.id}`}
          values={guest}
          errors={errors}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="secondary" loading={pending}>
            Speichern<span className="sr-only">: {name}</span>
          </Button>
        </div>
      </form>
      <ConfirmAction
        action={actions.remove}
        fields={{ householdId, guestId: guest.id }}
        label={
          <>
            Entfernen<span className="sr-only">: {name}</span>
          </>
        }
        icon={<TrashIcon size={20} />}
        variant="ghost"
        title={`${name} entfernen?`}
        description="Die Person und ihre Antworten werden gelöscht."
        confirmLabel="Ja, entfernen"
      />
    </Card>
  );
}

function NewGuest({ householdId, action }: { householdId: number; action: FormAction }) {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(action, {
    onSuccess: () => (document.getElementById("new-guest-form") as HTMLFormElement | null)?.reset(),
  });
  return (
    <Card className="flex flex-col gap-4">
      <h3 className="text-lg font-semibold text-ink">Person hinzufügen</h3>
      <form id="new-guest-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormStatus state={state} statusRef={statusRef} />
        <input type="hidden" name="householdId" value={householdId} />
        <GuestFields prefix="new" errors={errors} />
        <div>
          <Button type="submit" icon={<PlusIcon size={20} />} loading={pending}>
            Person hinzufügen
          </Button>
        </div>
      </form>
    </Card>
  );
}
