"use client";

import { useCallback, useEffect, useId, useRef, useState, type FocusEvent } from "react";

/**
 * Zustand + Tastatur-/Fokuslogik für ein ausklappbares Menü (Disclosure-Muster):
 * - Button mit `aria-expanded` / `aria-controls`
 * - beim Öffnen Fokus auf den ersten Link im Panel
 * - Escape schließt und setzt den Fokus zurück auf den Button
 * - Fokus wandert per Tastatur aus dem Menü (Tab) → schließt
 * - Tippen/Klicken neben Menü und Button → schließt
 *
 * Wichtig für iPhones (Safari und Chrome, beide WebKit): Links bekommen beim Antippen keinen
 * Fokus; der Fokus verlässt das Menü dann mit `relatedTarget = null`, noch bevor der Klick
 * ausgelöst wird. Ein Blur ohne neues Ziel darf das Menü deshalb nicht schließen – sonst
 * verschwindet das Menü unter dem Finger und die Navigation findet nicht statt.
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
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) close();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, close]);

  /** Am umschließenden Element anbringen: schließt, wenn der Fokus per Tastatur hinauswandert. */
  const onContainerBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget as Node | null;
    if (open && next && !event.currentTarget.contains(next)) setOpen(false);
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
