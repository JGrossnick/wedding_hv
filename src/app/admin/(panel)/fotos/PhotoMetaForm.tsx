"use client";
import { FormStatus, useFormAction, type FormAction } from "@/components/forms";
import { Button, Field, Input } from "@/components/ui";

export function PhotoMetaForm({ action, id, caption, album }: { action: FormAction; id: number; caption: string; album: string }) {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(action);
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      <FormStatus state={state} statusRef={statusRef} />
      <input type="hidden" name="id" value={id} />
      <Field label="Bildunterschrift" optional error={errors.caption} id={`cap-${id}`}>
        {(p) => <Input {...p} name="caption" defaultValue={caption} maxLength={200} />}
      </Field>
      <Field label="Album" optional error={errors.album} id={`alb-${id}`}>
        {(p) => <Input {...p} name="album" defaultValue={album} maxLength={60} />}
      </Field>
      <div>
        <Button type="submit" variant="secondary" loading={pending}>
          Speichern<span className="sr-only">: Foto {id}</span>
        </Button>
      </div>
    </form>
  );
}
