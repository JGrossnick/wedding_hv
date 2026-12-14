"use client";
/**
 * Gemeinsames Muster für Formulare mit Server Actions (wie das Zusageformular):
 * - Absenden per `onSubmit` + `startTransition` → React setzt die Felder bei Fehlern NICHT
 *   zurück; ohne JavaScript funktioniert `action` weiterhin.
 * - Nach jeder Antwort wird der Hinweis fokussiert (Screenreader + Tastatur).
 */
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import { INITIAL_FORM_STATE, type FormState } from "@/lib/form-state";

export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

export function useFormAction(action: FormAction, options: { onSuccess?: (state: FormState) => void } = {}) {
  const [state, dispatch, pending] = useActionState(action, INITIAL_FORM_STATE);
  const statusRef = useRef<HTMLDivElement>(null);
  const { onSuccess } = options;

  useEffect(() => {
    if (!state.nonce) return;
    statusRef.current?.focus();
    if (state.status === "success") onSuccess?.(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur bei neuer Antwort
  }, [state.nonce]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => dispatch(data));
  }

  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};
  return { state, dispatch, pending, onSubmit, statusRef, errors };
}
