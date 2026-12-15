"use client";
/**
 * Editor für Blogbeiträge (Admin und Gäste mit Schreibrecht). Rechte prüft die Action.
 */
import { Fragment } from "react";
import { ConfirmAction, FormStatus, MarkdownEditor, useFormAction } from "@/components/forms";
import { Button, Card, Field, ImageIcon, Input, RadioGroup, TrashIcon, cn } from "@/components/ui";
import { deletePostAction, savePostAction } from "@/app/actions/posts";
import type { PostStatus } from "@/db/schema";

export type PostEditorValues = {
  id?: number;
  title: string;
  slug: string;
  excerpt: string;
  bodyMd: string;
  coverPhotoId: number | null;
  status: PostStatus;
};

export type CoverOption = { id: number; label: string };

/**
 * `revision` (z. B. `updatedAt`): Nach dem Speichern lädt der Server den neuen Stand; dann werden
 * nur die Felder neu aufgebaut – die Erfolgs-/Fehlermeldung bleibt stehen.
 */
export function PostEditor({
  values,
  covers,
  notice,
  revision,
}: {
  values: PostEditorValues;
  covers: CoverOption[];
  notice?: string;
  revision?: string;
}) {
  const { state, pending, onSubmit, statusRef, errors } = useFormAction(savePostAction);
  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        <FormStatus state={state} statusRef={statusRef} />
        {notice && state.status === "idle" ? (
          <p role="status" className="rounded-lg border border-success/30 bg-success-soft px-5 py-4 text-base text-success">
            {notice}
          </p>
        ) : null}
        <Fragment key={revision ?? "neu"}>
          {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
          <input type="hidden" name="currentSlug" value={values.slug} />
          <Card className="flex flex-col gap-6">
            <Field label="Titel" error={errors.title} id="post-title">
              {(p) => <Input {...p} name="title" defaultValue={values.title} maxLength={140} />}
            </Field>
            <Field
              label="Adresse (Slug)"
              optional
              hint="Teil der Adresse, z. B. „anreise-tipps“. Leer lassen = automatisch aus dem Titel."
              error={errors.slug}
              id="post-slug"
            >
              {(p) => <Input {...p} name="slug" defaultValue={values.slug} maxLength={80} autoComplete="off" />}
            </Field>
            <Field label="Kurzbeschreibung" optional hint="Erscheint in der Übersicht." error={errors.excerpt} id="post-excerpt">
              {(p) => <Input {...p} name="excerpt" defaultValue={values.excerpt} maxLength={300} />}
            </Field>
            <MarkdownEditor name="bodyMd" label="Text" id="post-body" defaultValue={values.bodyMd} error={errors.bodyMd} maxLength={50_000} />
          </Card>

          <Card>
            <fieldset className="flex flex-col gap-3">
              <legend className="font-serif text-xl font-medium text-ink sm:text-2xl">Titelbild</legend>
              <p className="text-sm text-ink-muted">Nur freigegebene Fotos aus der Galerie.</p>
              {errors.coverPhotoId ? <p className="text-sm font-semibold text-danger">{errors.coverPhotoId}</p> : null}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <CoverChoice id={null} label="Kein Titelbild" checked={values.coverPhotoId === null} />
                {covers.map((c) => (
                  <CoverChoice key={c.id} id={c.id} label={c.label} checked={values.coverPhotoId === c.id} />
                ))}
              </div>
            </fieldset>
          </Card>

          <Card>
            <RadioGroup
              name="status"
              legend="Sichtbarkeit"
              defaultValue={values.status}
              error={errors.status}
              orientation="horizontal"
              options={[
                { value: "entwurf", label: "Entwurf", description: "Nur du siehst den Beitrag." },
                { value: "veröffentlicht", label: "Veröffentlichen", description: "Alle Gäste sehen den Beitrag im Blog." },
              ]}
            />
          </Card>
        </Fragment>

        <div>
          <Button type="submit" size="lg" loading={pending} loadingLabel="Wird gespeichert …">
            Beitrag speichern
          </Button>
        </div>
      </form>

      {values.id ? (
        <div className="border-t border-line pt-6">
          <ConfirmAction
            action={deletePostAction}
            fields={{ id: values.id }}
            label="Beitrag löschen"
            icon={<TrashIcon size={20} />}
            variant="ghost"
            title="Beitrag löschen?"
            description={`„${values.title}“ wird endgültig gelöscht.`}
            confirmLabel="Endgültig löschen"
          />
        </div>
      ) : null}
    </div>
  );
}

function CoverChoice({ id, label, checked }: { id: number | null; label: string; checked: boolean }) {
  return (
    <label
      className={cn(
        "group relative flex aspect-square cursor-pointer flex-col overflow-hidden rounded-md border-2 border-line bg-surface-muted",
        "has-checked:border-accent has-checked:ring-2 has-checked:ring-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-focus",
      )}
    >
      <input type="radio" name="coverPhotoId" value={id ?? ""} defaultChecked={checked} className="sr-only" />
      {id ? (
        // eslint-disable-next-line @next/next/no-img-element -- geschützte Route, kein Optimierer
        <img src={`/api/fotos/${id}/thumb`} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full flex-col items-center justify-center gap-2 text-sage-ink">
          <ImageIcon size={28} />
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 bg-surface/90 px-2 py-1 text-sm text-ink">{label}</span>
    </label>
  );
}
