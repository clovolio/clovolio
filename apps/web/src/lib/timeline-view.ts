/** Pure helpers for the timeline page: picking a month on the chart and paging the list by year. */

/** Index of the month closest to `x`, for `n` months spread evenly from `left` over `width` px. */
export function nearestIndex(x: number, left: number, width: number, n: number): number {
  if (n <= 0) return -1;
  if (n === 1) return 0;
  const i = Math.round(((x - left) * (n - 1)) / width);
  return Math.min(n - 1, Math.max(0, i));
}

/**
 * Year pages for the month-by-month list: years that have months, newest first; the chosen year
 * (the latest when none or unknown) and its newer and older neighbours.
 */
export function yearPage(
  months: readonly string[],
  chosen: string | null,
): { years: string[]; year: string | null; newer: string | null; older: string | null } {
  const years = [...new Set(months.map((m) => m.slice(0, 4)))].sort().reverse();
  const year = chosen && years.includes(chosen) ? chosen : (years[0] ?? null);
  const i = year ? years.indexOf(year) : -1;
  return {
    years,
    year,
    newer: i > 0 ? years[i - 1]! : null,
    older: i >= 0 && i < years.length - 1 ? years[i + 1]! : null,
  };
}
