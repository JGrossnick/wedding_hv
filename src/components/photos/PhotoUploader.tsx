"use client";
/**
 * Mehrere Fotos auswählen → im Browser verkleinern → einzeln hochladen (Server Action).
 * Fortschritt pro Bild: Warten → Verkleinern → Hochladen → Fertig/Fehler.
 */
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { uploadPhotoAction } from "@/app/actions/photos";
import { Alert, Button, CameraIcon, CheckCircleIcon, AlertIcon, Field, Input, SpinnerIcon } from "@/components/ui";
import { resizeImage } from "./resize";

type ItemState = "wartet" | "verkleinern" | "hochladen" | "fertig" | "fehler";
type Item = { key: string; name: string; state: ItemState; message?: string; preview?: string };

const PROGRESS: Record<ItemState, number> = { wartet: 0, verkleinern: 25, hochladen: 60, fertig: 100, fehler: 100 };
const LABEL: Record<ItemState, string> = {
  wartet: "Wartet",
  verkleinern: "Wird verkleinert …",
  hochladen: "Wird hochgeladen …",
  fertig: "Fertig",
  fehler: "Fehler",
};

export function PhotoUploader({ requiresApproval }: { requiresApproval: boolean }) {
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [album, setAlbum] = useState("");

  const update = (key: string, patch: Partial<Item>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  async function start() {
    const files = Array.from(inputRef.current?.files ?? []).slice(0, 50);
    if (files.length === 0) {
      setSummary("Bitte wähle mindestens ein Foto aus.");
      return;
    }
    const queue: Item[] = files.map((f, i) => ({ key: `${Date.now()}-${i}`, name: f.name, state: "wartet" }));
    setItems(queue);
    setSummary(null);
    setBusy(true);
    let okCount = 0;
    let pendingCount = 0;
    for (const [index, file] of files.entries()) {
      const { key } = queue[index];
      update(key, { state: "verkleinern" });
      let blob: Blob;
      try {
        blob = await resizeImage(file);
      } catch {
        update(key, { state: "fehler", message: "Dieses Foto kann dein Browser nicht verarbeiten. Bitte wähle ein JPEG- oder PNG-Bild." });
        continue;
      }
      update(key, { state: "hochladen", preview: URL.createObjectURL(blob) });
      const data = new FormData();
      data.set("file", new File([blob], "foto", { type: blob.type || "application/octet-stream" }));
      data.set("caption", caption);
      data.set("album", album);
      try {
        const result = await uploadPhotoAction(data);
        if (result.ok) {
          okCount++;
          if (result.pending) pendingCount++;
          update(key, { state: "fertig", message: result.message });
        } else {
          update(key, { state: "fehler", message: result.message });
        }
      } catch {
        update(key, { state: "fehler", message: "Das Hochladen hat leider nicht geklappt. Bitte versuche es noch einmal." });
      }
    }
    setBusy(false);
    setSummary(
      okCount === 0
        ? "Es wurde leider kein Foto hochgeladen."
        : `${okCount} ${okCount === 1 ? "Foto" : "Fotos"} hochgeladen.${pendingCount > 0 ? " Sie erscheinen in der Galerie, sobald das Brautpaar sie freigegeben hat." : ""}`,
    );
    if (inputRef.current) inputRef.current.value = "";
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {requiresApproval ? (
        <Alert tone="info" live="off">
          Deine Fotos werden vor dem Erscheinen in der Galerie kurz vom Brautpaar angesehen. Ortsangaben und Kameradaten
          werden automatisch entfernt.
        </Alert>
      ) : null}
      <div className="flex flex-col gap-2">
        <label htmlFor={inputId} className="text-base font-semibold text-ink">
          Fotos auswählen
        </label>
        <p id={`${inputId}-hint`} className="-mt-1 text-sm text-ink-muted">
          Du kannst mehrere Fotos auf einmal auswählen. Sie werden vor dem Hochladen automatisch verkleinert.
        </p>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          disabled={busy}
          aria-describedby={`${inputId}-hint`}
          className="block w-full min-h-12 cursor-pointer rounded-md border border-line-strong bg-surface px-4 py-2.5 text-base text-ink file:mr-4 file:cursor-pointer file:rounded-full file:border-0 file:bg-accent-soft file:px-4 file:py-2 file:font-semibold file:text-accent"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bildunterschrift" optional hint="Gilt für alle ausgewählten Fotos.">
          {(p) => <Input {...p} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} disabled={busy} />}
        </Field>
        <Field label="Album" optional hint="z. B. „Polterabend“">
          {(p) => <Input {...p} value={album} onChange={(e) => setAlbum(e.target.value)} maxLength={60} disabled={busy} />}
        </Field>
      </div>
      <div>
        <Button onClick={start} loading={busy} loadingLabel="Fotos werden hochgeladen …" icon={<CameraIcon size={20} />} size="lg">
          Hochladen
        </Button>
      </div>

      {items.length > 0 ? (
        <ul className="flex flex-col gap-3" aria-label="Fortschritt">
          {items.map((item, i) => (
            <li key={item.key} className="flex items-center gap-4 rounded-lg border border-line bg-surface p-3">
              <div className="size-16 shrink-0 overflow-hidden rounded-md bg-surface-muted">
                {item.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element -- lokale Vorschau (blob:)
                  <img src={item.preview} alt="" className="h-full w-full object-cover" />
                ) : null}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="truncate text-base text-ink">Foto {i + 1}</p>
                <progress
                  className="h-2 w-full overflow-hidden rounded-full accent-accent"
                  max={100}
                  value={PROGRESS[item.state]}
                  aria-label={`Foto ${i + 1}: ${LABEL[item.state]}`}
                />
                <p className={`flex items-center gap-1.5 text-sm ${item.state === "fehler" ? "font-semibold text-danger" : "text-ink-muted"}`}>
                  {item.state === "fertig" ? <CheckCircleIcon size={18} className="text-success" /> : null}
                  {item.state === "fehler" ? <AlertIcon size={18} /> : null}
                  {item.state === "verkleinern" || item.state === "hochladen" ? <SpinnerIcon size={18} /> : null}
                  {item.message ?? LABEL[item.state]}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div role="status" aria-live="polite">
        {summary ? <Alert tone={summary.startsWith("Es wurde") || summary.startsWith("Bitte") ? "warning" : "success"} live="off">{summary}</Alert> : null}
      </div>
    </div>
  );
}
