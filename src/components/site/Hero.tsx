import type { ReactNode } from "react";
import { ArchFrame } from "@/components/ui/ArchFrame";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Divider } from "@/components/ui/Divider";
import { ArrowRightIcon, CheckIcon } from "@/components/ui/icons";
import { CoupleNames } from "@/components/layout/CoupleNames";
import { Countdown } from "./Countdown";
import { formatDateLong, formatDateMedium, formatDateShort, toIso, type DateInput } from "./format";

export type HeroRsvp = {
  /** Ziel des Buttons, Standard `/zusage`. */
  href?: string;
  /** Zusage-Frist; wird unter dem Button angezeigt. */
  deadline?: DateInput;
  /** `open` = noch keine Antwort, `answered` = bereits beantwortet, `closed` = Frist vorbei. */
  status?: "open" | "answered" | "closed";
};

export type HeroProps = {
  /** Namen aus den Einstellungen, z. B. „Viviane & Hannes“. */
  coupleNames: string;
  /** Datum/Uhrzeit der Hochzeit. */
  date: DateInput;
  /** Ort, z. B. „Gut Sonnenhof, Musterstadt“. */
  location?: string;
  /** Bogentext über dem Foto, z. B. „Wir heiraten“. */
  arcLabel?: string;
  /** Paarfoto, z. B. `<Image src=… alt=… fill className="object-cover" />`. Ohne Foto: Platzhalter. */
  photo?: ReactNode;
  /** Countdown anzeigen (Standard: ja). */
  showCountdown?: boolean;
  rsvp?: HeroRsvp;
};

/** Startseiten-Kopf im Stil der Einladungskarte: Torbogen-Foto, Namen, Datum, Countdown, Zusage. */
export function Hero({ coupleNames, date, location, arcLabel, photo, showCountdown = true, rsvp }: HeroProps) {
  const status = rsvp?.status ?? "open";
  return (
    <section aria-labelledby="hero-title" className="overflow-hidden pt-10 pb-16 sm:pt-14 lg:pt-20 lg:pb-24">
      <Container className="grid items-center gap-y-20 lg:grid-cols-2 lg:gap-x-16">
        <ArchFrame arcLabel={arcLabel} placeholderLabel="Hier erscheint euer Foto" className="lg:max-w-[25rem]">
          {photo}
        </ArchFrame>

        <div className="flex flex-col items-center text-center">
          <h1 id="hero-title" className="text-accent">
            <CoupleNames names={coupleNames} className="block text-[2.875rem] leading-[1.15] sm:text-7xl lg:text-[4rem] xl:text-[4.5rem]" />
          </h1>
          <p className="mt-4 font-serif text-4xl text-accent lining-nums sm:text-5xl">
            <time dateTime={toIso(date)}>
              <span aria-hidden="true">{formatDateShort(date)}</span>
              <span className="sr-only">{formatDateLong(date)}</span>
            </time>
          </p>
          <p className="mt-4 text-sm font-semibold tracking-[0.24em] text-ink uppercase">
            {formatDateLong(date).split(",")[0]}
            {location ? (
              <>
                <span aria-hidden="true" className="mx-3 text-blush-deep">
                  ·
                </span>
                {location}
              </>
            ) : null}
          </p>

          <Divider variant="floral" className="my-10 w-full" />

          {showCountdown ? <Countdown target={toIso(date)} /> : null}

          {rsvp ? (
            <div className="mt-12 flex flex-col items-center gap-3">
              {status === "answered" ? (
                <Badge tone="success" icon={<CheckIcon size={16} />}>
                  Danke für deine Antwort!
                </Badge>
              ) : null}
              <Button
                href={rsvp.href ?? "/zusage"}
                size="lg"
                variant={status === "open" ? "primary" : "secondary"}
              >
                {status === "open" ? "Jetzt zusagen" : status === "answered" ? "Antwort ansehen oder ändern" : "Deine Antwort ansehen"}
                {status === "open" ? <ArrowRightIcon size={20} className="ml-1 inline" /> : null}
              </Button>
              {rsvp.deadline && status !== "closed" ? (
                <p className="text-base text-ink-muted">
                  Bitte antworte bis zum{" "}
                  <time dateTime={toIso(rsvp.deadline)} className="font-semibold text-ink">
                    {formatDateMedium(rsvp.deadline)}
                  </time>
                  .
                </p>
              ) : null}
              {status === "closed" ? (
                <p className="text-base text-ink-muted">Die Frist für Antworten ist abgelaufen.</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </Container>
    </section>
  );
}
