/** Realign options for a broken floor and money moves in a check-in */
import { type DecimalString, dec, toDecimalString } from './money.ts';
import { GOLD_UNITS, type GoalSpec, goalUnit } from './goals.ts';
import { addMonths, monthsBetween, type Month } from './months.ts';
import { MissingRateError, type UsdRates, convert } from './rates.ts';
import type { AssetClass } from './units.ts';
import { getUnit } from './units.ts';

export interface RealignInput {
  goal: GoalSpec;
  /** What the goal counts now, in the goal unit. */
  current: DecimalString;
  holdings: readonly { id: string; assetClass: AssetClass; unit: string }[];
  values: Readonly<Record<string, DecimalString>>;
  rates: UsdRates;
  base: string;
  /** The check-in month. */
  month: Month;
  /** Months to save over, 1 to 12 (default 3). */
  months?: number;
  /** Targets with a date take N from the date. */
  targetMonth?: Month | null;
}

export interface RealignOptions {
  gap: DecimalString;
  move: { amount: DecimalString; holdingId: string | null; holdingBaseValue: DecimalString | null };
  save: { months: number; perMonth: DecimalString; backBy: Month };
  lower: { newAmount: DecimalString };
}

/** Does this holding already count toward the goal? Moving money between such holdings fixes nothing. */
function counts(goal: GoalSpec, h: { assetClass: AssetClass; unit: string }): boolean {
  if (goal.measure === 'btc') return h.unit === 'BTC';
  if (goal.measure === 'stable_usdt') return h.assetClass === 'stable';
  if (goal.measure === 'gold_oz') return GOLD_UNITS.includes(h.unit);
  return goal.classes.includes(h.assetClass);
}

/** Round a monthly amount up: IDR to a 100,000 step, other units to their decimals. */
export function stepUp(v: DecimalString, unit: string): DecimalString {
  if (unit === 'IDR') return toDecimalString(dec(v).dividedBy(100000).ceil().times(100000));
  return toDecimalString(dec(v).toDecimalPlaces(getUnit(unit).decimals, 2 /* ROUND_CEIL */));
}

export function realignOptions(input: RealignInput): RealignOptions {
  const unit = goalUnit(input.goal);
  const gapD = dec(input.goal.amount).minus(dec(input.current));
  const gap = toDecimalString(gapD.isNegative() ? dec('0') : gapD);

  let months = input.months ?? 3;
  if (input.targetMonth)
    months = Math.min(12, Math.max(1, monthsBetween(input.month, input.targetMonth)));
  if (!Number.isInteger(months) || months < 1 || months > 12)
    throw new RangeError('months must be 1 to 12');

  // Largest holding (by value in base) that does not count toward this goal.
  let best: { id: string; v: ReturnType<typeof dec> } | null = null;
  for (const h of input.holdings) {
    const amount = input.values[h.id];
    if (!amount || counts(input.goal, h)) continue;
    let inBase: DecimalString;
    try {
      inBase = convert(amount, h.unit, input.base, input.rates);
    } catch (e) {
      if (e instanceof MissingRateError) continue;
      throw e;
    }
    const v = dec(inBase);
    if (v.isZero()) continue;
    if (!best || v.greaterThan(best.v)) best = { id: h.id, v };
  }

  return {
    gap,
    move: {
      amount: gap,
      holdingId: best?.id ?? null,
      holdingBaseValue: best ? toDecimalString(best.v) : null,
    },
    save: {
      months,
      perMonth: stepUp(toDecimalString(dec(gap).dividedBy(months)), unit),
      backBy: addMonths(input.month, months),
    },
    lower: {
      newAmount: toDecimalString(
        dec(input.current).toDecimalPlaces(getUnit(unit).decimals, 1 /* ROUND_DOWN */),
      ),
    },
  };
}

export type MoveSource = 'new_money' | (string & {});
export type MoveEffect = 'new_money' | 'same_class' | 'cross_class';

/** New holdings this month: new money, or money moved from another holding (not spending, not saving). */
export function classifyMoves(
  items: readonly { holdingId: string; source: MoveSource; baseValue: DecimalString }[],
  holdings: readonly { id: string; assetClass: AssetClass; unit: string }[],
): {
  newMoney: DecimalString;
  moved: DecimalString;
  items: { holdingId: string; source: MoveSource; effect: MoveEffect }[];
} {
  const byId = new Map(holdings.map((h) => [h.id, h]));
  let newMoney = dec('0');
  let moved = dec('0');
  const out = items.map((i) => {
    if (i.source === 'new_money') {
      newMoney = newMoney.plus(dec(i.baseValue));
      return { holdingId: i.holdingId, source: i.source, effect: 'new_money' as const };
    }
    if (i.source === i.holdingId) throw new RangeError('A holding cannot be moved from itself');
    const from = byId.get(i.source);
    const to = byId.get(i.holdingId);
    if (!from || !to)
      throw new RangeError(`Unknown holding in move: ${!from ? i.source : i.holdingId}`);
    moved = moved.plus(dec(i.baseValue));
    return {
      holdingId: i.holdingId,
      source: i.source,
      effect:
        from.assetClass === to.assetClass ? ('same_class' as const) : ('cross_class' as const),
    };
  });
  return { newMoney: toDecimalString(newMoney), moved: toDecimalString(moved), items: out };
}

/** "Save X a month for N months" for a gap in `unit` (N from 1 to 12). */
export function savePlan(
  gap: DecimalString,
  unit: string,
  month: Month,
  months: number,
): RealignOptions['save'] {
  if (!Number.isInteger(months) || months < 1 || months > 12)
    throw new RangeError('months must be 1 to 12');
  return {
    months,
    perMonth: stepUp(toDecimalString(dec(gap).dividedBy(months)), unit),
    backBy: addMonths(month, months),
  };
}
