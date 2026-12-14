import { Badge } from "@/components/ui/Badge";
import { CheckIcon, CloseIcon } from "@/components/ui/icons";
import { ANSWER_LABELS, type RsvpAnswer } from "@/lib/rsvp/types";

export type RsvpSummaryItem = { name: string; answers: { event: string; answer: RsvpAnswer | "offen" }[] };

/** Übersicht „Person → Programmpunkt → Antwort“ (Status immer mit Icon + Text, nie nur Farbe). */
export function RsvpSummary({ items, className }: { items: RsvpSummaryItem[]; className?: string }) {
  return (
    <ul className={className ?? "flex flex-col divide-y divide-line"}>
      {items.map((person, i) => (
        <li key={`${person.name}-${i}`} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <span className="font-semibold text-ink">{person.name}</span>
          <ul className="flex flex-wrap gap-2 sm:justify-end">
            {person.answers.map((a) => (
              <li key={a.event}>
                <Badge
                  tone={a.answer === "zugesagt" ? "success" : a.answer === "abgesagt" ? "danger" : "warning"}
                  icon={a.answer === "zugesagt" ? <CheckIcon size={16} /> : a.answer === "abgesagt" ? <CloseIcon size={16} /> : undefined}
                >
                  {a.event}: {ANSWER_LABELS[a.answer]}
                </Badge>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
