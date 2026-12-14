"use client";

import { useSyncExternalStore } from "react";

type CountdownProps = {
  /** Zeitpunkt der Hochzeit (ISO-String). */
  target: string;
  /** Text nach Ablauf, z. B. „Heute ist es so weit!“ */
  doneLabel?: string;
};

// Aktualisierung einmal pro Minute genügt (keine Sekunden – ruhiger, weniger Ablenkung).
function subscribe(callback: () => void) {
  const id = window.setInterval(callback, 30_000);
  return () => window.clearInterval(id);
}
const getMinute = () => Math.floor(Date.now() / 60_000);
// Auf dem Server (Prerendering) keine Uhrzeit lesen → Platzhalter.
const getServerMinute = () => null;

/**
 * Kleiner Countdown (Tage / Stunden / Minuten). Die aktuelle Zeit wird nur im
 * Browser gelesen, damit die Seite statisch vorgerendert werden kann.
 * Keine Live-Region: Screenreader lesen den Stand beim Erreichen vor, werden
 * aber nicht jede Minute unterbrochen.
 */
export function Countdown({ target, doneLabel = "Heute ist es so weit!" }: CountdownProps) {
  const nowMinute = useSyncExternalStore(subscribe, getMinute, getServerMinute);
  const targetMs = new Date(target).getTime();

  if (nowMinute !== null && targetMs - nowMinute * 60_000 <= 0) {
    return <p className="font-serif text-2xl text-accent">{doneLabel}</p>;
  }

  const diffMin = nowMinute === null ? null : Math.max(0, Math.floor(targetMs / 60_000) - nowMinute);
  const days = diffMin === null ? null : Math.floor(diffMin / 1440);
  const hours = diffMin === null ? null : Math.floor((diffMin % 1440) / 60);
  const minutes = diffMin === null ? null : diffMin % 60;

  const units: Array<[number | null, string, string]> = [
    [days, "Tag", "Tage"],
    [hours, "Stunde", "Stunden"],
    [minutes, "Minute", "Minuten"],
  ];

  return (
    <div>
      <p className="sr-only">
        {diffMin === null
          ? "Countdown wird geladen"
          : `Noch ${days} ${days === 1 ? "Tag" : "Tage"}, ${hours} ${hours === 1 ? "Stunde" : "Stunden"} und ${minutes} ${minutes === 1 ? "Minute" : "Minuten"}`}
      </p>
      <ul aria-hidden="true" className="flex items-stretch justify-center divide-x divide-line">
        {units.map(([value, one, many]) => (
          <li key={many} className="flex min-w-20 flex-col items-center px-4 sm:min-w-24 sm:px-6">
            <span className="font-serif text-4xl leading-none text-accent tabular-nums lining-nums sm:text-5xl">
              {value === null ? "–" : value}
            </span>
            <span className="mt-2 text-xs font-semibold tracking-[0.18em] text-ink-muted uppercase">
              {value === 1 ? one : many}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
