import { formatDateShort, formatTime } from "@/components/site/format";
import type { AdminEvent } from "@/lib/admin/events";

/** Programmpunkte als schmale DTOs für Client-Formulare. */
export function eventOptions(events: AdminEvent[]) {
  return events.map((e) => ({
    id: e.id,
    title: e.title,
    rsvpEnabled: e.rsvpEnabled,
    dateLabel: `${formatDateShort(e.startsAt)}, ${formatTime(e.startsAt)} Uhr`,
  }));
}
