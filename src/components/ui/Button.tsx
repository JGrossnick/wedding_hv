import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";
import { SpinnerIcon } from "./icons";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "lg";

type CommonProps = {
  variant?: ButtonVariant;
  /** `md` = 48 px hoch, `lg` = 56 px (z. B. Zusage-CTA). Nie kleiner als 44 px. */
  size?: ButtonSize;
  /** Zeigt einen Ladeindikator und sperrt den Button. */
  loading?: boolean;
  /** Text für Screenreader während des Ladens. */
  loadingLabel?: string;
  fullWidth?: boolean;
  /** Optionales Icon vor dem Text (dekorativ). */
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
};

export type ButtonAsButtonProps = CommonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof CommonProps> & { href?: undefined };

export type ButtonAsLinkProps = CommonProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof CommonProps | "href"> & { href: string };

export type ButtonProps = ButtonAsButtonProps | ButtonAsLinkProps;

const base =
  "inline-flex items-center justify-center gap-2.5 rounded-full font-sans font-semibold tracking-[0.01em] " +
  "transition-[background-color,border-color,color,box-shadow] duration-200 ease-gentle select-none " +
  "disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-on-accent shadow-card hover:bg-accent-strong active:bg-accent-strong",
  secondary:
    "border border-accent bg-surface text-accent hover:bg-accent-soft hover:text-accent-strong",
  ghost: "text-accent hover:bg-accent-soft hover:text-accent-strong",
  danger: "bg-danger text-on-accent hover:bg-danger-strong",
};

const sizes: Record<ButtonSize, string> = {
  md: "min-h-12 px-6 text-base",
  lg: "min-h-14 px-8 text-lg",
};

/** Klassen eines Buttons – z. B. für eigene Elemente im gleichen Look. */
export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: Pick<CommonProps, "variant" | "size" | "fullWidth" | "className"> = {}) {
  return cn(base, variants[variant], sizes[size], fullWidth && "w-full", className);
}

/**
 * Button oder – mit `href` – ein Link im Button-Look (next/link).
 * Für Formulare mit Server Actions: `SubmitButton` (zeigt Ladezustand automatisch).
 */
export function Button(props: ButtonProps) {
  const {
    variant,
    size,
    loading = false,
    loadingLabel = "Wird geladen …",
    fullWidth,
    icon,
    className,
    children,
    ...rest
  } = props;
  const classes = buttonClasses({ variant, size, fullWidth, className });
  const content = (
    <>
      {loading ? <SpinnerIcon size={20} /> : icon}
      <span>{children}</span>
      {loading ? <span className="sr-only">{loadingLabel}</span> : null}
    </>
  );

  if (rest.href !== undefined) {
    const { href, ...anchorProps } = rest as Omit<ButtonAsLinkProps, keyof CommonProps>;
    return (
      <Link href={href} className={classes} aria-disabled={loading || undefined} {...anchorProps}>
        {content}
      </Link>
    );
  }

  const { type = "button", disabled, ...buttonProps } = rest as Omit<ButtonAsButtonProps, keyof CommonProps>;
  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...buttonProps}
    >
      {content}
    </button>
  );
}
