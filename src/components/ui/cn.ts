/** Verbindet CSS-Klassen und ignoriert leere Werte (kleiner Ersatz für clsx). */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
