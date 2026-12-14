"use client";
import { useActionState } from "react";
import { Alert, Card, Field, Input, SubmitButton } from "@/components/ui";
import { setupFirstAdmin } from "@/app/actions/auth";
import { INITIAL_AUTH_STATE } from "@/app/actions/auth-state";

/** Erst-Einrichtung: legt den ersten Admin an (nur mit Einrichtungs-Code). */
export function SetupForm({ passwordMinLength }: { passwordMinLength: number }) {
  const [state, formAction] = useActionState(setupFirstAdmin, INITIAL_AUTH_STATE);
  const errors = state.fieldErrors ?? {};
  return (
    <Card padding="lg" className="w-full max-w-lg">
      <h1 className="text-center font-serif text-3xl font-medium text-ink sm:text-4xl">Website einrichten</h1>
      <p className="mt-3 text-center text-base text-ink-muted">
        Lege das erste Konto für die Verwaltung an. Weitere Personen kannst du danach im Admin-Bereich hinzufügen.
      </p>
      {state.status === "error" && state.message ? (
        <Alert tone="danger" className="mt-6">
          {state.message}
        </Alert>
      ) : null}
      <form action={formAction} className="mt-8 flex flex-col gap-6" noValidate>
        <Field label="Einrichtungs-Code" hint="Steht in der Umgebungsvariable ADMIN_SETUP_TOKEN." error={errors.token} required>
          {({ invalid, ...p }) => <Input {...p} invalid={invalid} name="token" type="password" autoComplete="off" maxLength={200} />}
        </Field>
        <Field label="Dein Name" hint="Damit meldest du dich später an, z. B. dein Vorname." error={errors.name} required>
          {({ invalid, ...p }) => (
            <Input {...p} invalid={invalid} name="name" defaultValue={state.name} autoComplete="username" maxLength={60} />
          )}
        </Field>
        <Field
          label="Passwort"
          hint={`Mindestens ${passwordMinLength} Zeichen – gern ein ganzer Satz.`}
          error={errors.password}
          required
        >
          {({ invalid, ...p }) => (
            <Input {...p} invalid={invalid} name="password" type="password" autoComplete="new-password" maxLength={200} />
          )}
        </Field>
        <Field label="Passwort wiederholen" error={errors.passwordRepeat} required>
          {({ invalid, ...p }) => (
            <Input {...p} invalid={invalid} name="passwordRepeat" type="password" autoComplete="new-password" maxLength={200} />
          )}
        </Field>
        <SubmitButton size="lg" fullWidth loadingLabel="Wird eingerichtet …">
          Konto anlegen
        </SubmitButton>
      </form>
    </Card>
  );
}
