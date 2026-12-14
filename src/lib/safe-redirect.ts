/**
 * Rücksprung-Ziel nach dem Login (`?next=`): nur relative, interne Pfade.
 * Erlaubt: `/`, `/blog/mein-artikel`, `/zusage` – keine Query, kein Fragment,
 * kein `//host`, kein `/\host`, keine Schemata. Alles andere → Fallback.
 */
const SAFE_PATH = /^\/(?!\/)[A-Za-z0-9\-/_]*$/;

export function safeNextPath(input: unknown, fallback = "/"): string {
  if (typeof input !== "string" || input.length === 0 || input.length > 200) return fallback;
  if (!SAFE_PATH.test(input) || input.includes("//")) return fallback;
  return input;
}
