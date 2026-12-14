"use client";
import { useActionState, useMemo } from "react";
import { LoginCard } from "@/components/site/LoginCard";
import { Alert } from "@/components/ui/Alert";
import { loginWithCode } from "@/app/actions/auth";
import { INITIAL_AUTH_STATE, type AuthFormState } from "@/app/actions/auth-state";

/** Gast-Login mit Code (Formular). `next` wird serverseitig erneut geprüft. */
export function LoginForm({ next = "/", initialState }: { next?: string; initialState?: AuthFormState }) {
  const action = useMemo(() => loginWithCode.bind(null, next), [next]);
  const [state, formAction] = useActionState(action, initialState ?? INITIAL_AUTH_STATE);
  return (
    <LoginCard
      action={formAction}
      defaultCode={state.code}
      error={state.status === "error" ? "Bitte prüfe deinen Code." : undefined}
      notice={state.status === "error" && state.message ? <Alert tone="danger">{state.message}</Alert> : undefined}
    />
  );
}
