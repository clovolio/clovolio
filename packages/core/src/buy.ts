/** Buy check: does paying for this from a class or holding break a floor? */
import { type DecimalString, cmp, dec, sub, sum, toDecimalString } from './money.ts';
import {
  GOLD_UNITS,
  type GoalSpec,
  type HoldingRef,
  type SnapshotInput,
  goalUnit,
  measure,
} from './goals.ts';
import { convert } from './rates.ts';
import type { AssetClass } from './units.ts';

export type PaysFrom = { assetClass: AssetClass } | { holdingId: string };

export interface BuyCheckInput {
  goals: readonly { id: string; name: string; spec: GoalSpec }[];
  holdings: readonly HoldingRef[];
  snapshot: SnapshotInput;
  paysFrom: PaysFrom;
  amount: DecimalString;
  /** Currency of the amount. */
  unit: string;
}

export interface BuyEffect {
  goalId: string;
  name: string;
  unit: string;
  have: DecimalString;
  floor: DecimalString;
  after: DecimalString;
  breaks: boolean;
  shortBy: DecimalString | null;
  /** Free to spend above this floor before the buy. */
  surplus: DecimalString;
}

function counts(
  spec: GoalSpec,
  h: { assetClass: AssetClass; unit: string } | null,
  cls: AssetClass,
): boolean {
  if (spec.measure === 'btc') return h?.unit === 'BTC';
  if (spec.measure === 'stable_usdt') return cls === 'stable';
  // Gold by weight: a holding in a gold unit; paying from the gold class as a whole counts too.
  if (spec.measure === 'gold_oz') return h ? GOLD_UNITS.includes(h.unit) : cls === 'gold';
  return spec.classes.includes(cls);
}

export function buyCheck(i: BuyCheckInput): {
  breaks: boolean;
  available: DecimalString;
  affected: BuyEffect[];
} {
  let holding: HoldingRef | null = null;
  let cls: AssetClass;
  if ('holdingId' in i.paysFrom) {
    const id = i.paysFrom.holdingId;
    holding = i.holdings.find((h) => h.id === id) ?? null;
    if (!holding) throw new RangeError(`Unknown holding: ${id}`);
    cls = holding.assetClass;
  } else cls = i.paysFrom.assetClass;

  // Money available in the paying source, in the buy currency.
  const sources = holding ? [holding] : i.holdings.filter((h) => h.assetClass === cls);
  const available = sum(
    sources
      .filter((h) => i.snapshot.values[h.id] !== undefined)
      .map((h) => convert(i.snapshot.values[h.id]!, h.unit, i.unit, i.snapshot.rates)),
  );

  const affected: BuyEffect[] = [];
  for (const g of i.goals) {
    if (g.spec.kind !== 'floor' || !counts(g.spec, holding, cls)) continue;
    const unit = goalUnit(g.spec);
    const have = measure(g.spec, i.holdings, i.snapshot);
    const spend = convert(i.amount, i.unit, unit, i.snapshot.rates);
    const after = sub(have, spend);
    const breaks = cmp(after, g.spec.amount) < 0;
    const surplusD = dec(have).minus(dec(g.spec.amount));
    affected.push({
      goalId: g.id,
      name: g.name,
      unit,
      have,
      floor: toDecimalString(dec(g.spec.amount)),
      after,
      breaks,
      shortBy: breaks ? sub(g.spec.amount, after) : null,
      surplus: surplusD.isNegative() ? '0' : toDecimalString(surplusD),
    });
  }
  return { breaks: affected.some((a) => a.breaks), available, affected };
}

/**
 * Bar for one floor in the buy check: what you have now is 100 %; where the floor and the amount
 * left after the buy sit on it (whole percents, kept within 0..100).
 */
export function buyBar(
  have: DecimalString,
  floor: DecimalString,
  after: DecimalString,
): { afterPct: number; floorPct: number } {
  const h = dec(have);
  const pct = (v: DecimalString) =>
    h.lte(0) ? 0 : Math.min(100, Math.max(0, dec(v).dividedBy(h).times(100).round().toNumber())); // not money
  return { afterPct: pct(after), floorPct: pct(floor) };
}
