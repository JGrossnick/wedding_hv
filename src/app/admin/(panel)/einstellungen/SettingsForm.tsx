"use client";
import { FormStatus, useFormAction } from "@/components/forms";
import { Button, Card, Checkbox, Field, Heading, Input } from "@/components/ui";
import type { SettingKey } from "@/db/settings-keys";
import { saveSettingsAction } from "./actions";
import { BOOL_KEYS, DATETIME_KEYS, MB_KEYS, SETTING_GROUPS } from "./fields";

export type SettingFieldValue = { key: SettingKey; label: string; value: string };

const INPUT_TYPES: Partial<Record<SettingKey, string>> = {
  contact_email: "email",
  public_url: "url",
  photo_max_dimension: "number",
};

export function SettingsForm({ values }: { values: Record<SettingKey, SettingFieldValue> }) {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(saveSettingsAction);
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <FormStatus state={state} statusRef={statusRef} />
      {SETTING_GROUPS.map((group) => (
        <Card key={group.title} className="flex flex-col gap-5">
          <Heading level={3} size="sm">
            {group.title}
          </Heading>
          {group.keys.map((key) => {
            const v = values[key];
            const hint = group.hints?.[key];
            if (BOOL_KEYS.includes(key)) {
              return <Checkbox key={key} name={key} id={`set-${key}`} label={v.label} defaultChecked={v.value === "true"} description={hint} />;
            }
            const type = DATETIME_KEYS.includes(key) ? "datetime-local" : MB_KEYS.includes(key) ? "text" : (INPUT_TYPES[key] ?? "text");
            return (
              <Field key={key} label={MB_KEYS.includes(key) ? v.label.replace("(Bytes)", "(MB)") : v.label} hint={hint} error={errors[key]} id={`set-${key}`}>
                {(p) => (
                  <Input
                    {...p}
                    name={key}
                    type={type}
                    inputMode={MB_KEYS.includes(key) ? "decimal" : undefined}
                    defaultValue={v.value}
                    autoComplete="off"
                  />
                )}
              </Field>
            );
          })}
        </Card>
      ))}
      <div>
        <Button type="submit" size="lg" loading={pending} loadingLabel="Wird gespeichert …">
          Einstellungen speichern
        </Button>
      </div>
    </form>
  );
}
