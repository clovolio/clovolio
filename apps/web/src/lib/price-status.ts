/** Prices count as stale after two hours (they refresh every 30 minutes while the app is in use). */
export const STALE_AFTER_MINUTES = 120;

/**
 * Age of the freshest automatic price, and whether the app should point it out: only when prices
 * are stale or none comes from a source (all typed by hand). Fresh prices stay quiet.
 */
export function priceFreshness(rates: readonly { ageMinutes: number; manual: boolean }[]): {
  age: number | null;
  show: boolean;
} {
  const auto = rates.filter((r) => !r.manual);
  const age = auto.length ? Math.min(...auto.map((r) => r.ageMinutes)) : null;
  return { age, show: age === null || age > STALE_AFTER_MINUTES };
}
