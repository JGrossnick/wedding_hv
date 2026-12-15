"use client";
/**
 * Zusageformular (Client). Alle Regeln werden serverseitig erneut geprüft (rules.ts) –
 * die Begrenzungen hier sind nur Komfort.
 *
 * - Absenden per `onSubmit` + `startTransition`, damit React das Formular bei Fehlern NICHT
 *   zurücksetzt (Eingaben bleiben erhalten). Ohne JavaScript funktioniert `action` weiterhin.
 * - `key={view.version}`: Nach Speichern/Konflikt lädt der Server den aktuellen Stand neu
 *   (`refresh()`); die Felder werden mit den frischen Werten neu aufgebaut.
 */
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { RsvpSummary } from "@/components/content/RsvpSummary";
import { formatDateLong, formatTime } from "@/components/site/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Field,
  FieldError,
  Heading,
  Input,
  RadioGroup,
  Select,
  Textarea,
  CheckIcon,
  CloseIcon,
  UsersIcon,
} from "@/components/ui";
import type { RsvpEventView, RsvpGuestView, RsvpView } from "@/lib/rsvp/store";
import {
  ALLERGIES_MAX,
  DIET_SELECT_OPTIONS,
  MESSAGE_MAX,
  NAME_MAX,
  fieldName,
  type FieldErrors,
  type NewGuestKind,
  type RsvpActionState,
} from "@/lib/rsvp/types";
import { submitRsvp } from "./actions";

const INITIAL: RsvpActionState = { status: "idle" };

type RsvpAction = (prev: RsvpActionState, formData: FormData) => Promise<RsvpActionState>;

/**
 * `action`: Standard ist die Gast-Action; der Admin-Bereich übergibt eine an den Haushalt
 * gebundene Admin-Action (gleiche Regeln, ohne Frist).
 */
export function RsvpForm({ view, action = submitRsvp, note }: { view: RsvpView; action?: RsvpAction; note?: string }) {
  const [state, formAction, pending] = useActionState(action, INITIAL);
  const statusRef = useRef<HTMLDivElement>(null);

  // Nach jeder Antwort des Servers den Hinweis fokussieren (Screenreader + Tastatur).
  useEffect(() => {
    if (state.nonce) statusRef.current?.focus();
  }, [state.nonce]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  const errorCount = Object.keys(errors).length;

  return (
    <div className="flex flex-col gap-8">
      <div ref={statusRef} tabIndex={-1} className="scroll-mt-6 empty:hidden">
        {state.status === "success" ? (
          <Alert tone="success" title={state.message}>
            {state.summary && state.summary.length > 0 ? (
              <div className="mt-2">
                <p className="font-semibold">Eure Antwort im Überblick:</p>
                <RsvpSummary items={state.summary} />
              </div>
            ) : null}
          </Alert>
        ) : null}
        {state.status === "conflict" ? (
          <Alert tone="warning" title="Neuer Stand geladen">
            {state.message}
          </Alert>
        ) : null}
        {/* Frist während des Ausfüllens abgelaufen: Server lehnt ab – immer sichtbar melden,
            auch falls die Seite (z. B. aus dem Cache) noch das Formular zeigt. */}
        {state.status === "deadline" ? (
          <Alert tone="warning" title="Die Frist für Antworten ist abgelaufen">
            {state.message}
          </Alert>
        ) : null}
        {state.status === "error" ? (
          <Alert tone="danger" title={state.message}>
            {errorCount > 0
              ? `${errorCount === 1 ? "Ein Feld braucht" : `${errorCount} Felder brauchen`} noch deine Aufmerksamkeit.`
              : null}
          </Alert>
        ) : null}
      </div>

      <form action={formAction} onSubmit={handleSubmit} noValidate className="flex flex-col gap-10">
        <input type="hidden" name={fieldName.version} value={view.version} />
        <RsvpFields key={view.version} view={view} errors={errors} />
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <Button type="submit" size="lg" loading={pending} loadingLabel="Wird gespeichert …">
            Antwort speichern
          </Button>
          <p className="text-sm text-ink-muted">{note ?? "Du kannst deine Antwort bis zur Frist jederzeit ändern."}</p>
        </div>
      </form>
    </div>
  );
}

type NewPerson = { key: string; kind: NewGuestKind };

function newKey(): string {
  return Math.random().toString(36).slice(2, 10) || "x";
}

function RsvpFields({ view, errors }: { view: RsvpView; errors: FieldErrors }) {
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [added, setAdded] = useState<NewPerson[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);

  useEffect(() => {
    if (focusId) document.getElementById(focusId)?.focus();
  }, [focusId]);

  const companionsUsed =
    view.guests.filter((g) => g.isCompanion && !removed.has(g.id)).length + added.filter((p) => p.kind === "companion").length;
  const companionsLeft = Math.max(0, view.maxCompanions - companionsUsed);

  function add(kind: NewGuestKind) {
    const key = newKey();
    setAdded((list) => [...list, { key, kind }]);
    setFocusId(`${fieldName.newGuest(key, "first")}-input`);
  }

  return (
    <>
      <section aria-labelledby="personen" className="flex flex-col gap-6">
        <Heading level={2} id="personen" size="md">
          {view.guests.length + added.length > 1 ? "Eure Antworten" : "Deine Antwort"}
        </Heading>
        {view.guests.map((g) =>
          removed.has(g.id) ? (
            <RemovedCard
              key={g.id}
              guest={g}
              onUndo={() =>
                setRemoved((s) => {
                  const next = new Set(s);
                  next.delete(g.id);
                  return next;
                })
              }
            />
          ) : (
            <PersonCard
              key={g.id}
              prefix={`g.${g.id}`}
              title={[g.firstName, g.lastName].filter(Boolean).join(" ")}
              kind={g.isChild ? "child" : g.isCompanion ? "companion" : null}
              events={view.events}
              defaults={g}
              errors={errors}
              editableName={g.removable}
              onRemove={
                g.removable
                  ? () => {
                      setRemoved((s) => new Set(s).add(g.id));
                    }
                  : undefined
              }
            />
          ),
        )}
        {added.map((p, i) => (
          <PersonCard
            key={p.key}
            prefix={`n.${p.key}`}
            title={p.kind === "child" ? `Neues Kind ${i + 1}` : `Neue Begleitperson ${i + 1}`}
            kind={p.kind}
            isNew
            events={view.events}
            errors={errors}
            editableName
            onRemove={() => setAdded((list) => list.filter((x) => x.key !== p.key))}
          />
        ))}
      </section>

      {view.maxCompanions > 0 || view.childrenAllowed ? (
        <section aria-labelledby="begleitung" className="flex flex-col gap-4">
          <Heading level={2} id="begleitung" size="md">
            Begleitung & Kinder
          </Heading>
          {view.maxCompanions > 0 ? (
            <p className="text-base text-ink-muted" aria-live="polite">
              {companionsLeft > 0
                ? `Du kannst noch ${companionsLeft} ${companionsLeft === 1 ? "Begleitperson" : "Begleitpersonen"} hinzufügen.`
                : "Ihr habt alle möglichen Begleitpersonen eingetragen."}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            {view.maxCompanions > 0 ? (
              <Button
                variant="secondary"
                icon={<UsersIcon size={20} />}
                onClick={() => add("companion")}
                disabled={companionsLeft === 0}
              >
                Begleitperson hinzufügen
              </Button>
            ) : null}
            {view.childrenAllowed ? (
              <Button variant="secondary" icon={<UsersIcon size={20} />} onClick={() => add("child")}>
                Kind hinzufügen
              </Button>
            ) : null}
          </div>
          <FieldError>{errors[fieldName.companions]}</FieldError>
          <FieldError>{errors[fieldName.children]}</FieldError>
        </section>
      ) : null}

      <section aria-labelledby="nachricht-titel" className="flex flex-col gap-6">
        <Heading level={2} id="nachricht-titel" size="md">
          Noch etwas?
        </Heading>
        <Field
          label="Nachricht an das Brautpaar"
          optional
          hint="z. B. Fragen, Musikwünsche oder einfach liebe Grüße."
          error={errors[fieldName.message]}
          id="nachricht"
        >
          {({ invalid, ...p }) => (
            <Textarea
              {...p}
              invalid={invalid}
              name={fieldName.message}
              defaultValue={view.message}
              maxLength={MESSAGE_MAX}
              rows={4}
            />
          )}
        </Field>
        <div>
          <Checkbox
            id="einwilligung"
            name={fieldName.consent}
            defaultChecked={view.allergyConsent}
            invalid={Boolean(errors[fieldName.consent])}
            aria-describedby={errors[fieldName.consent] ? "einwilligung-fehler" : undefined}
            label="Ich bin einverstanden, dass ihr die Angaben zu Allergien und Unverträglichkeiten für die Essensplanung speichert."
            description="Nur nötig, wenn oben Allergien eingetragen sind – auch für die anderen Personen deines Haushalts. Wenn du die Felder leerst, werden die Angaben gelöscht."
          />
          <div className="pl-9">
            <FieldError id="einwilligung-fehler">{errors[fieldName.consent]}</FieldError>
          </div>
        </div>
      </section>
    </>
  );
}

function eventLegend(e: RsvpEventView) {
  return `${e.title} · ${formatDateLong(e.startsAt)}, ${formatTime(e.startsAt)} Uhr`;
}

function PersonCard({
  prefix,
  title,
  kind,
  isNew = false,
  events,
  defaults,
  errors,
  editableName,
  onRemove,
}: {
  prefix: string;
  title: string;
  kind: NewGuestKind | null;
  isNew?: boolean;
  events: RsvpEventView[];
  defaults?: RsvpGuestView;
  errors: FieldErrors;
  editableName: boolean;
  onRemove?: () => void;
}) {
  const f = (part: string) => `${prefix}.${part}`;
  const headingId = `${prefix}-titel`.replace(/\./g, "-");
  return (
    <section aria-labelledby={headingId}>
      <Card className="flex flex-col gap-6">
        {isNew ? <input type="hidden" name={f("kind")} value={kind ?? "companion"} /> : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Heading level={3} size="sm" id={headingId}>
              {title}
            </Heading>
            {kind === "child" ? <Badge tone="accent">Kind</Badge> : null}
            {kind === "companion" ? <Badge tone="accent">Begleitung</Badge> : null}
          </div>
          {onRemove ? (
            <Button variant="ghost" icon={<CloseIcon size={20} />} onClick={onRemove}>
              Entfernen<span className="sr-only">: {title}</span>
            </Button>
          ) : null}
        </div>

        {editableName ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Vorname" error={errors[f("first")]} id={`${f("first")}-input`} required>
              {({ invalid, ...p }) => (
                <Input
                  {...p}
                  invalid={invalid}
                  name={f("first")}
                  defaultValue={defaults?.firstName ?? ""}
                  maxLength={NAME_MAX}
                  autoComplete="off"
                />
              )}
            </Field>
            <Field label="Nachname" optional error={errors[f("last")]} id={`${f("last")}-input`}>
              {({ invalid, ...p }) => (
                <Input
                  {...p}
                  invalid={invalid}
                  name={f("last")}
                  defaultValue={defaults?.lastName ?? ""}
                  maxLength={NAME_MAX}
                  autoComplete="off"
                />
              )}
            </Field>
          </div>
        ) : null}

        {events.map((e) => (
          <RadioGroup
            key={e.id}
            name={f(`e.${e.id}`)}
            legend={
              <>
                {eventLegend(e)}
                <span className="sr-only"> – {title}</span>
              </>
            }
            hint={e.locationName ?? undefined}
            orientation="horizontal"
            defaultValue={defaults?.answers[e.id]}
            error={errors[f(`e.${e.id}`)]}
            options={[
              {
                value: "zugesagt",
                label: "Ja, dabei",
                icon: <CheckIcon size={24} />,
              },
              {
                value: "abgesagt",
                label: "Leider nicht",
                icon: <CloseIcon size={24} />,
              },
            ]}
          />
        ))}

        <div className="grid gap-5">
          <Field label="Essenswunsch" error={errors[f("diet")]} id={`${f("diet")}-input`}>
            {({ invalid, ...p }) => (
              <Select
                {...p}
                invalid={invalid}
                name={f("diet")}
                defaultValue={defaults?.diet ?? (kind === "child" ? "kinder" : "standard")}
                options={DIET_SELECT_OPTIONS}
              />
            )}
          </Field>
          <Field
            label="Allergien oder Unverträglichkeiten"
            optional
            hint="z. B. Nüsse, Laktose"
            error={errors[f("allergies")]}
            id={`${f("allergies")}-input`}
          >
            {({ invalid, ...p }) => (
              <Input
                {...p}
                invalid={invalid}
                name={f("allergies")}
                defaultValue={defaults?.allergies ?? ""}
                maxLength={ALLERGIES_MAX}
                autoComplete="off"
              />
            )}
          </Field>
        </div>
      </Card>
    </section>
  );
}

function RemovedCard({ guest, onUndo }: { guest: RsvpGuestView; onUndo: () => void }) {
  const name = [guest.firstName, guest.lastName].filter(Boolean).join(" ");
  return (
    <Card tone="muted" className="flex flex-wrap items-center justify-between gap-3">
      <input type="hidden" name={fieldName.guest(guest.id, "remove")} value="1" />
      <p className="text-base text-ink">
        <span className="font-semibold">{name}</span> wird beim Speichern entfernt.
      </p>
      <Button variant="ghost" onClick={onUndo}>
        Rückgängig<span className="sr-only">: {name} behalten</span>
      </Button>
    </Card>
  );
}
