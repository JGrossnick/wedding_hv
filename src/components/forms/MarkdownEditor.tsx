"use client";
/**
 * Markdown-Feld mit „Schreiben“/„Vorschau“. Die Vorschau rendert der Server (previewMarkdown)
 * mit derselben sicheren Komponente wie die fertige Seite. Das Textfeld bleibt immer im
 * Formular (nur ausgeblendet), damit der Inhalt mitgesendet wird.
 */
import { useRef, useState, useTransition, type ReactNode } from "react";
import { previewMarkdown } from "@/app/actions/preview";
import { Field, SpinnerIcon, Textarea, cn } from "@/components/ui";

type MarkdownEditorProps = {
  name: string;
  label: string;
  defaultValue: string;
  error?: string;
  id: string;
  rows?: number;
  maxLength?: number;
  hint?: ReactNode;
};

const tabClass = (active: boolean) =>
  cn(
    "min-h-11 cursor-pointer rounded-full px-5 text-base font-semibold transition-colors",
    active ? "bg-accent text-on-accent" : "text-accent hover:bg-accent-soft",
  );

export function MarkdownEditor({ name, label, defaultValue, error, id, rows = 14, maxLength, hint }: MarkdownEditorProps) {
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [preview, setPreview] = useState<ReactNode>(null);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLTextAreaElement>(null);

  function showPreview() {
    setMode("preview");
    const value = ref.current?.value ?? "";
    startTransition(async () => {
      setPreview(await previewMarkdown(value));
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2" role="group" aria-label={`${label}: Ansicht`}>
        <button type="button" className={tabClass(mode === "write")} aria-pressed={mode === "write"} onClick={() => setMode("write")}>
          Schreiben
        </button>
        <button type="button" className={tabClass(mode === "preview")} aria-pressed={mode === "preview"} onClick={showPreview}>
          Vorschau
        </button>
      </div>
      <div hidden={mode !== "write"}>
        <Field
          label={label}
          id={id}
          error={error}
          hint={
            hint ?? (
              <>
                Markdown: **fett**, *kursiv*, ## Zwischenüberschrift, - Aufzählung, [Linktext](https://…). Fotos:
                ![Beschreibung](/api/fotos/12)
              </>
            )
          }
        >
          {(p) => <Textarea {...p} ref={ref} name={name} defaultValue={defaultValue} rows={rows} maxLength={maxLength} className="font-mono text-base" />}
        </Field>
      </div>
      {mode === "preview" ? (
        <div className="min-h-40 rounded-lg border border-line bg-bg p-5" aria-live="polite" aria-busy={pending}>
          <p className="mb-3 text-xs font-semibold tracking-[0.22em] text-ink-muted uppercase">Vorschau</p>
          {pending ? (
            <p className="flex items-center gap-2 text-ink-muted">
              <SpinnerIcon size={20} /> Vorschau wird erstellt …
            </p>
          ) : (
            preview
          )}
        </div>
      ) : null}
    </div>
  );
}
