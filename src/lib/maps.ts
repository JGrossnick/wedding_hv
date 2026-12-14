/**
 * Link „Route planen“ – ein normaler externer Link (kein eingebettetes iframe, kein Tracking
 * auf unserer Seite, CSP bleibt streng). Referrer wird durch `Referrer-Policy: same-origin`
 * nicht übertragen.
 */
export function mapsHref(address: string | null | undefined): string | undefined {
  const query = address?.replace(/\s+/g, " ").trim();
  if (!query) return undefined;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

/** Alternative ohne Google: OpenStreetMap-Suche. */
export function osmHref(address: string | null | undefined): string | undefined {
  const query = address?.replace(/\s+/g, " ").trim();
  if (!query) return undefined;
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}`;
}
