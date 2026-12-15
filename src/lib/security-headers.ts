/**
 * Security-Header für alle Antworten (SECURITY.md §12) – eingebunden in `next.config.ts`.
 * Reines Modul ohne `server-only`, damit `next.config.ts` und Unit-Tests es laden können.
 *
 * CSP bewusst STATISCH (keine Nonce): Nonces erzwingen dynamisches Rendern jeder Seite und sind
 * laut Next-Doku mit Partial Prerendering/Cache Components unvereinbar. Daher `'unsafe-inline'`
 * für Skripte (Next-Hydration nutzt Inline-Skripte); dafür keine fremden Quellen, kein `eval`
 * (außer `next dev`), kein Framing, `form-action`/`base-uri`/`object-src` gesperrt.
 * Restrisiko Inline-Injektion: React-Escaping, Markdown ohne HTML, kein dangerouslySetInnerHTML.
 */
export function contentSecurityPolicy(isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // blob: Upload-Vorschau (URL.createObjectURL), data: QR-Codes (SVG als data-URI)
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
    "media-src 'self'",
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
  ].join("; ");
}

export type HeaderEntry = { key: string; value: string };

export function securityHeaders(isDev = process.env.NODE_ENV === "development"): HeaderEntry[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(isDev) },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "same-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  ];
}
