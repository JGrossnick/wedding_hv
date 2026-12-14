/**
 * Adresse der Website für QR-Codes/Druckbogen.
 * Reihenfolge: Einstellung `public_url` → `VERCEL_PROJECT_PRODUCTION_URL` → Request-Header.
 */
import { normalizeGuestCode } from "@/lib/auth/codes";

const HOST = /^[a-z0-9.-]+(:\d{1,5})?$/i;

export function publicBaseUrl(setting: string, headers: Headers, env: Record<string, string | undefined> = process.env): string {
  if (setting.trim()) return setting.trim().replace(/\/+$/, "");
  const prod = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (prod && HOST.test(prod)) return `https://${prod}`;
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").split(",")[0].trim();
  const protoHeader = (headers.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  if (!HOST.test(host)) return "http://localhost:3000";
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = protoHeader === "http" || protoHeader === "https" ? protoHeader : local ? "http" : "https";
  return `${proto}://${host}`;
}

/** QR-Ziel: `<base>/l#WORT-12345` – der Code steht im Fragment (nie in Server-Logs). */
export function qrLoginUrl(base: string, code: string): string {
  const canonical = normalizeGuestCode(code);
  if (!canonical) throw new Error("qrLoginUrl: ungültiger Code");
  return `${base}/l#${canonical}`;
}
