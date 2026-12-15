import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FloralSprig } from "@/components/ui/Floral";
import { Input } from "@/components/ui/Input";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { CoupleNames } from "@/components/layout/CoupleNames";

export type LoginCardProps = {
  /** Server Action (oder `formAction` aus useActionState) für das Formular. */
  action: string | ((formData: FormData) => void | Promise<void>);
  /** Namen des Paares (optional, für die Begrüßung). */
  coupleNames?: string;
  /** Fehlertext am Codefeld (z. B. „Diesen Code kennen wir leider nicht.“). */
  error?: ReactNode;
  /** Zusätzlicher Bereich über dem Formular, z. B. ein `<Alert>` (Rate-Limit, abgelaufene Sitzung). */
  notice?: ReactNode;
  /** Vorbelegung, z. B. nach einem Fehler. */
  defaultCode?: string;
  /** Name des Eingabefelds (Standard `code`). */
  fieldName?: string;
  /** Link zur Datenschutzerklärung. */
  privacyHref?: string;
  /** Rücksprung-Ziel nach dem Login (verstecktes Feld; der Server prüft es erneut). */
  next?: string;
};

/** Anmeldung für Gäste mit einem einzigen Code-Feld. */
export function LoginCard({
  action,
  coupleNames,
  error,
  notice,
  defaultCode,
  fieldName = "code",
  privacyHref = "/datenschutz",
  next,
}: LoginCardProps) {
  return (
    <Card padding="lg" className="w-full max-w-lg">
      <div className="flex flex-col items-center text-center">
        {coupleNames ? (
          <p className="text-accent">
            <CoupleNames names={coupleNames} className="text-5xl leading-tight" />
          </p>
        ) : null}
        <FloralSprig className="mt-3 w-32" />
        <h1 className="mt-5 font-serif text-3xl font-medium text-ink sm:text-4xl">Schön, dass du da bist</h1>
        <p className="mt-3 text-base text-ink-muted">
          Gib deinen persönlichen Code ein. Den Code findest du auf deiner Einladung.
        </p>
      </div>

      {notice ? <div className="mt-6">{notice}</div> : null}

      <form action={action} className="mt-8 flex flex-col gap-6" noValidate>
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <Field
          label="Dein Code"
          hint="Groß- und Kleinschreibung ist egal, der Bindestrich auch."
          error={error}
          required
        >
          {({ invalid, ...p }) => (
            <Input
              {...p}
              invalid={invalid}
              name={fieldName}
              defaultValue={defaultCode}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              enterKeyHint="go"
              placeholder="z. B. SONNE-48217"
              className="min-h-16 text-center font-semibold tracking-[0.2em] uppercase placeholder:font-normal placeholder:tracking-[0.08em] placeholder:normal-case sm:text-xl"
            />
          )}
        </Field>
        <SubmitButton size="lg" fullWidth loadingLabel="Anmeldung läuft …">
          Anmelden
        </SubmitButton>
      </form>

      <p className="mt-6 text-center text-sm text-ink-muted">
        Oder scanne einfach den QR-Code auf deiner Einladung.
        <br />
        <Link href={privacyHref} className="prose-link inline-flex min-h-11 items-center">
          Datenschutz
        </Link>
      </p>
    </Card>
  );
}
