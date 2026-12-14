"use client";
import { ConfirmAction, FormStatus, useFormAction } from "@/components/forms";
import { Badge, Button, Card, Field, Input } from "@/components/ui";
import { changePasswordAction, createAdminAction, setAdminDisabledAction } from "./actions";

export type AdminRow = { id: number; name: string; disabled: boolean; lastLogin: string | null; isSelf: boolean };

export function AdminList({ admins }: { admins: AdminRow[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {admins.map((a) => (
        <li key={`${a.id}-${a.disabled}`}>
          <Card tone="muted" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-ink">
                {a.name}
                {a.isSelf ? <Badge tone="accent">Du</Badge> : null}
                {a.disabled ? <Badge tone="danger">Deaktiviert</Badge> : <Badge tone="success">Aktiv</Badge>}
              </p>
              <p className="text-sm text-ink-muted">{a.lastLogin ? `Zuletzt angemeldet: ${a.lastLogin}` : "Noch nie angemeldet"}</p>
            </div>
            {a.isSelf ? null : a.disabled ? (
              <ConfirmAction
                action={setAdminDisabledAction}
                fields={{ id: a.id, disabled: "false" }}
                label={<>Wieder aktivieren<span className="sr-only">: {a.name}</span></>}
                variant="secondary"
                title={`${a.name} wieder aktivieren?`}
                description="Die Person kann sich danach wieder mit ihrem Passwort anmelden."
                confirmLabel="Aktivieren"
                confirmVariant="primary"
              />
            ) : (
              <ConfirmAction
                action={setAdminDisabledAction}
                fields={{ id: a.id, disabled: "true" }}
                label={<>Deaktivieren<span className="sr-only">: {a.name}</span></>}
                variant="ghost"
                title={`${a.name} deaktivieren?`}
                description="Die Person wird sofort abgemeldet und kann sich nicht mehr anmelden. Du kannst sie später wieder aktivieren."
                confirmLabel="Deaktivieren"
              />
            )}
          </Card>
        </li>
      ))}
    </ul>
  );
}

function PasswordFields({ errors, prefix }: { errors: Record<string, string>; prefix: string }) {
  return (
    <>
      <Field label="Passwort" hint="Mindestens 12 Zeichen – gern ein ganzer Satz." error={errors.password} id={`${prefix}-pw`}>
        {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" />}
      </Field>
      <Field label="Passwort wiederholen" error={errors.passwordRepeat} id={`${prefix}-pw2`}>
        {(p) => <Input {...p} name="passwordRepeat" type="password" autoComplete="new-password" />}
      </Field>
    </>
  );
}

export function NewAdminForm() {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(createAdminAction, {
    onSuccess: () => (document.getElementById("new-admin-form") as HTMLFormElement | null)?.reset(),
  });
  return (
    <form id="new-admin-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormStatus state={state} statusRef={statusRef} />
      <Field label="Name" hint="Damit meldet sich die Person an, z. B. „Trauzeugin Kim“." error={errors.name} id="na-name">
        {(p) => <Input {...p} name="name" maxLength={60} autoComplete="off" />}
      </Field>
      <PasswordFields errors={errors} prefix="na" />
      <div>
        <Button type="submit" loading={pending}>
          Admin anlegen
        </Button>
      </div>
    </form>
  );
}

export function ChangePasswordForm() {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(changePasswordAction, {
    onSuccess: () => (document.getElementById("pw-form") as HTMLFormElement | null)?.reset(),
  });
  return (
    <form id="pw-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormStatus state={state} statusRef={statusRef} />
      <Field label="Aktuelles Passwort" error={errors.current} id="pw-current">
        {(p) => <Input {...p} name="current" type="password" autoComplete="current-password" />}
      </Field>
      <PasswordFields errors={errors} prefix="pw" />
      <div>
        <Button type="submit" loading={pending}>
          Passwort ändern
        </Button>
      </div>
    </form>
  );
}
