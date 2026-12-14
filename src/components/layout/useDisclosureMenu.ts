"use client";

import { useCallback, useEffect, useId, useRef, useState, type FocusEvent } from "react";

/**
 * Zustand + Tastatur-/Fokuslogik für ein ausklappbares Menü (Disclosure-Muster):
 * - Button mit `aria-expanded` / `aria-controls`
 * - beim Öffnen Fokus auf den ersten Link im Panel
 * - Escape schließt und setzt den Fokus zurück auf den Button
 * - Fokus verlässt das Menü (Tab/Klick daneben) → schließt
 */
export function useDisclosureMenu() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  /** Am umschließenden Element anbringen: schließt, wenn der Fokus hinauswandert. */
  const onContainerBlur = (event: FocusEvent<HTMLElement>) => {
    if (open && !event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  };

  return {
    open,
    close,
    toggle: () => setOpen((v) => !v),
    panelId,
    buttonRef,
    panelRef,
    onContainerBlur,
  };
}
