"use client";
/**
 * QR-Login: Der Code steht im Fragment (`/l#SONNE-48217`) und wird nie an den Server
 * geschickt (kein Server-Log). Wir lesen ihn, entfernen ihn sofort aus Adresszeile und
 * Verlauf und rufen dieselbe Server Action wie das Login-Formular auf (gleiches Rate-Limit).
 */
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { LoginCard } from "@/components/site/LoginCard";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { SpinnerIcon } from "@/components/ui/icons";
import { loginWithCode } from "@/app/actions/auth";
import { INITIAL_AUTH_STATE } from "@/app/actions/auth-state";

export function QrLogin() {
  const action = useMemo(() => loginWithCode.bind(null, "/"), []);
  const [state, dispatch, pending] = useActionState(action, INITIAL_AUTH_STATE);
  const [phase, setPhase] = useState<"reading" | "submitted" | "form">("reading");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    let code = "";
    try {
      code = decodeURIComponent(window.location.hash.slice(1)).slice(0, 64);
    } catch {
      code = "";
    }
    // Code sofort aus Adresszeile und Verlauf entfernen.
    window.history.replaceState(null, "", "/l");
    if (!code.trim()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- einmalige Auswertung des Fragments nach dem Mounten
      setPhase("form");
      return;
    }
    const data = new FormData();
    data.set("code", code);
    setPhase("submitted");
    startTransition(() => dispatch(data));
  }, [dispatch]);

  const loading = phase === "reading" || (phase === "submitted" && (pending || state.status === "idle"));
  if (loading) {
    return (
      <Card padding="lg" className="w-full max-w-lg text-center">
        <div role="status" className="flex flex-col items-center gap-4">
          <SpinnerIcon size={36} className="text-accent" />
          <h1 className="font-serif text-3xl font-medium text-ink">Du wirst angemeldet …</h1>
          <p className="text-base text-ink-muted">Einen Moment bitte.</p>
        </div>
        <noscript>
          <p className="mt-6 text-base text-ink">
            Für die Anmeldung per QR-Code wird JavaScript benötigt.{" "}
            <a className="prose-link" href="/login">
              Hier kannst du deinen Code von der Einladungskarte eingeben.
            </a>
          </p>
        </noscript>
      </Card>
    );
  }

  return (
    <LoginCard
      action={dispatch}
      defaultCode={state.code}
      error={state.status === "error" ? "Bitte prüfe deinen Code." : undefined}
      notice={
        state.status === "error" && state.message ? (
          <Alert tone="danger">{state.message}</Alert>
        ) : (
          <Alert tone="info" live="off">
            Der QR-Code hat leider nicht geklappt. Gib deinen Code einfach hier ein.
          </Alert>
        )
      }
    />
  );
}
