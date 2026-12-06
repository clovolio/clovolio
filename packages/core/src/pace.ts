/** Targets with a date (doc 01 §7.5): the monthly amount needed and whether last month kept pace. */
import { type DecimalString, dec, toDecimalString } from './money.ts';
import { type Month, monthsBetween } from './months.ts';
import { stepUp } from './realign.ts';

export interface PaceInput {
  amount: DecimalString;
  current: DecimalString;
  /** Value one month earlier, when known. */
  previousCurrent?: DecimalString | null;
  /** The month `current` belongs to. */
  month: Month;
  targetMonth: Month;
  unit: string;
}

export interface Pace {
  monthsLeft: number;
  perMonthNeeded: DecimalString;
  reached: boolean;
  /** null when there is no previous month to compare. */
  onPace: boolean | null;
  behindBy: DecimalString | null;
}

export function targetPace(i: PaceInput): Pace {
  const monthsLeft = Math.max(0, monthsBetween(i.month, i.targetMonth));
  const left = dec(i.amount).minus(dec(i.current));
  const reached = !left.isPositive() || left.isZero();
  if (reached) return { monthsLeft, perMonthNeeded: '0', reached, onPace: true, behindBy: null };
  const perMonthNeeded = stepUp(toDecimalString(left.dividedBy(Math.max(1, monthsLeft))), i.unit);
  if (i.previousCurrent === undefined || i.previousCurrent === null)
    return { monthsLeft, perMonthNeeded, reached, onPace: null, behindBy: null };
  const neededLast = dec(i.amount)
    .minus(dec(i.previousCurrent))
    .dividedBy(monthsLeft + 1);
  const gained = dec(i.current).minus(dec(i.previousCurrent));
  const onPace = gained.greaterThanOrEqualTo(neededLast);
  return {
    monthsLeft,
    perMonthNeeded,
    reached,
    onPace,
    behindBy: onPace ? null : stepUp(toDecimalString(neededLast.minus(gained)), i.unit),
  };
}
