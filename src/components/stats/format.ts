/** Zahlenformatierung für Statistik-Anzeigen (Deutsch). */
const nf = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
const pf = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 0 });

/** „12,3 MB“ (Dezimal-Einheiten wie bei Vercel Blob). */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} Byte`;
  const units = ["kB", "MB", "GB", "TB"];
  let v = bytes / 1000;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${nf.format(v)} ${units[i]}`;
}

export const formatPercent = (ratio: number) => pf.format(Number.isFinite(ratio) ? ratio : 0);

/** „1 Tag“ / „5 Tage“ */
export const daysLabel = (n: number) => `${n} ${n === 1 ? "Tag" : "Tage"}`;
