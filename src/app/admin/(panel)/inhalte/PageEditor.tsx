"use client";
import { FormStatus, MarkdownEditor, useFormAction } from "@/components/forms";
import { Button, Card, Field, Input } from "@/components/ui";
import { savePageAction } from "./actions";

/** `revision` (z. B. `updatedAt`): neuer Stand → nur die Felder neu aufbauen, Meldung bleibt stehen. */
export function PageEditor({ slug, title, bodyMd, revision }: { slug: string; title: string; bodyMd: string; revision?: string }) {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(savePageAction);
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <FormStatus state={state} statusRef={statusRef} />
      <input type="hidden" name="slug" value={slug} />
      <Card key={revision ?? "neu"} className="flex flex-col gap-6">
        <Field label="Überschrift" error={errors.title} id="page-title">
          {(p) => <Input {...p} name="title" defaultValue={title} maxLength={120} />}
        </Field>
        <MarkdownEditor name="bodyMd" label="Text" id="page-body" defaultValue={bodyMd} error={errors.bodyMd} rows={18} />
      </Card>
      <div>
        <Button type="submit" size="lg" loading={pending} loadingLabel="Wird gespeichert …">
          Seite speichern
        </Button>
      </div>
    </form>
  );
}
