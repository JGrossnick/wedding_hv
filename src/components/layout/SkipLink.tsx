/** ID des Hauptinhalts – Ziel des Skip-Links. Jede Seite rendert genau ein `<Main>`. */
export const MAIN_CONTENT_ID = "inhalt";

/** „Zum Inhalt springen“ – erscheint erst bei Tastaturfokus (WCAG 2.4.1). */
export function SkipLink() {
  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      className="sr-only rounded-md bg-accent-strong px-5 py-3 font-semibold text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
    >
      Zum Inhalt springen
    </a>
  );
}
