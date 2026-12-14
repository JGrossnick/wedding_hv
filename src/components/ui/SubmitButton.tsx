"use client";

import { useFormStatus } from "react-dom";
import { Button, type ButtonAsButtonProps } from "./Button";

type SubmitButtonProps = Omit<ButtonAsButtonProps, "type" | "loading">;

/**
 * Absende-Button für `<form action={serverAction}>`: zeigt während der
 * Übertragung automatisch den Ladezustand (useFormStatus).
 */
export function SubmitButton(props: SubmitButtonProps) {
  const { pending } = useFormStatus();
  return <Button {...props} type="submit" loading={pending} />;
}
