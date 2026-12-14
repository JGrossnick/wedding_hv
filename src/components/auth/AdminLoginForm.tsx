"use client";
import { useActionState } from "react";
import { Alert, Card, Field, FloralSprig, Input, SubmitButton } from "@/components/ui";
import { loginAdmin } from "@/app/actions/auth";
import { INITIAL_AUTH_STATE } from "@/app/actions/auth-state";

/** Anmeldung für Admins (Name + Passwort; Passwort-Manager funktionieren). */
export function AdminLoginForm() {
  const [state, formAction] = useActionState(loginAdmin, INITIAL_AUTH_STATE);
  const errors = state.fieldErrors ?? {};
  return (
    <Card padding="lg" className="w-full max-w-lg">
      <div className="flex flex-col items-center text-center">
        <p className="text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">Verwaltung</p>
        <FloralSprig className="mt-3 w-28" />
        <h1 className="mt-4 font-serif text-3xl font-medium text-ink sm:text-4xl">Anmeldung für das Team</h1>
      </div>
      {state.status === "error" && state.message ? (
        <Alert tone="danger" className="mt-6">
          {state.message}
        </Alert>
      ) : null}
      <form action={formAction} className="mt-8 flex flex-col gap-6" noValidate>
        <Field label="Name" error={errors.name} required>
          {({ invalid, ...p }) => (
            <Input {...p} invalid={invalid} name="name" defaultValue={state.name} autoComplete="username" autoCapitalize="words" maxLength={60} />
          )}
        </Field>
        <Field label="Passwort" error={errors.password} required>
          {({ invalid, ...p }) => (
            <Input {...p} invalid={invalid} name="password" type="password" autoComplete="current-password" maxLength={200} />
          )}
        </Field>
        <SubmitButton size="lg" fullWidth loadingLabel="Anmeldung läuft …">
          Anmelden
        </SubmitButton>
      </form>
    </Card>
  );
}
