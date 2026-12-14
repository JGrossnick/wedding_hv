/**
 * Client-IP aus den Request-Headern (nur für das pseudonymisierte Rate-Limiting).
 *
 * Auf Vercel setzt die Plattform `x-real-ip` und `x-forwarded-for` selbst und überschreibt
 * vom Client mitgeschickte Werte (Schutz vor IP-Spoofing). Reihenfolge laut docs/SECURITY.md §4.1:
 * 1. `x-real-ip`
 * 2. erstes Element von `x-forwarded-for`
 * 3. `"unknown"` (lokal / `next start` ohne Proxy davor – dann teilen sich alle Anfragen
 *    einen Zähler; für Entwicklung und E2E unkritisch).
 * Bitte beim ersten Deployment verifizieren (SECURITY.md §4.1).
 *
 * Die IP wird nie gespeichert oder geloggt – nur `hashIp(clientIp)` landet in `login_attempts`.
 * Kein "server-only": reine Funktion, damit sie in Unit-Tests prüfbar ist.
 */
const MAX_IP_LENGTH = 64;
// IPv4, IPv6 (auch mit eingebetteter IPv4) – grob, verhindert nur Müllwerte.
const IP_PATTERN = /^[0-9a-fA-F:.]+$/;

function clean(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim();
  if (v.length === 0 || v.length > MAX_IP_LENGTH || !IP_PATTERN.test(v)) return null;
  return v.toLowerCase();
}

export function clientIpFromHeaders(headers: Pick<Headers, "get">): string {
  return (
    clean(headers.get("x-real-ip")) ??
    clean(headers.get("x-forwarded-for")?.split(",")[0]) ??
    "unknown"
  );
}
