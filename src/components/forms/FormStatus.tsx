"use client";
import type { RefObject } from "react";
import { Alert } from "@/components/ui";
import type { FormState } from "@/lib/form-state";

/** Ergebnis-Hinweis einer Formular-Action (fokussierbar, Live-Region über `Alert`). */
export function FormStatus({ state, statusRef, className }: { state: FormState; statusRef: RefObject<HTMLDivElement | null>; className?: string }) {
  const errorCount = state.status === "error" ? Object.keys(state.fieldErrors ?? {}).length : 0;
  return (
    <div ref={statusRef} tabIndex={-1} className={`scroll-mt-6 outline-none empty:hidden ${className ?? ""}`}>
      {state.status === "success" && state.message ? <Alert tone="success">{state.message}</Alert> : null}
      {state.status === "conflict" ? (
        <Alert tone="warning" title="Neuer Stand geladen">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "error" ? (
        <Alert tone="danger" title={state.message}>
          {errorCount > 1 ? `${errorCount} Felder brauchen noch deine Aufmerksamkeit.` : null}
        </Alert>
      ) : null}
    </div>
  );
}
