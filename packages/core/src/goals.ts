/** Goal measures and evaluation. */
import { type DecimalString, cmp, dec, percent, sub, sum, toDecimalString } from './money.ts';
import { GRAMS_PER_TROY_OUNCE, type UsdRates, convert } from './rates.ts';
import type { AssetClass } from './units.ts';

export type GoalKind = 'floor' | 'target';
export type GoalMeasure = 'classes' | 'btc' | 'stable_usdt' | 'gold_oz';
export const GOAL_KINDS: readonly GoalKind[] = ['floor', 'target'];
export const GOAL_MEASURES: readonly GoalMeasure[] = ['classes', 'btc', 'stable_usdt', 'gold_oz'];

/** Gold units counted by weight; each is one troy ounce except GOLDG (one gram). */
export const GOLD_UNITS: readonly string[] = ['XAU', 'PAXG', 'XAUT', 'GOLDG'];

export interface GoalSpec {
  kind: GoalKind;
  measure: GoalMeasure;
  /** Used when measure = 'classes' (one or more). */
  classes: readonly AssetClass[];
  /** Fiat code for 'classes'; 'BTC' for 'btc'; 'USDT' for 'stable_usdt'; 'XAU' for 'gold_oz'. */
  currency: string;
  amount: DecimalString;
}

export interface HoldingRef {
  id: string;
  assetClass: AssetClass;
  unit: string;
}

export interface SnapshotInput {
  /** Amount per holding id, in the holding's own unit. */
  values: Readonly<Record<string, DecimalString>>;
  rates: UsdRates;
}

export type GoalStatus = 'safe' | 'below_floor' | 'reached' | 'in_progress' | 'no_data';

export interface GoalEvaluation {
  status: GoalStatus;
  unit: string;
  current: DecimalString;
  target: DecimalString;
  /** 0..100, for the progress bar and "x% there". */
  pct: number;
  ok: boolean;
  broken: boolean;
  /** Floors that are kept: money above the floor. */
  freeAboveFloor: DecimalString | null;
  /** Floors that are broken: how far below. */
  shortBy: DecimalString | null;
  /** Targets not reached yet: how much is left. */
  toGo: DecimalString | null;
}

export function goalUnit(goal: Pick<GoalSpec, 'measure' | 'currency'>): string {
  if (goal.measure === 'btc') return 'BTC';
  if (goal.measure === 'stable_usdt') return 'USDT';
  if (goal.measure === 'gold_oz') return 'XAU';
  return goal.currency;
}

/** What the goal counts right now, in its own unit. Only holdings in the snapshot count. */
export function measure(
  goal: GoalSpec,
  holdings: readonly HoldingRef[],
  snap: SnapshotInput,
): DecimalString {
  const unit = goalUnit(goal);
  const parts: DecimalString[] = [];
  for (const h of holdings) {
    const v = snap.values[h.id];
    if (v === undefined) continue;
    if (goal.measure === 'btc') {
      if (h.unit === 'BTC') parts.push(v);
    } else if (goal.measure === 'gold_oz') {
      if (h.unit === 'GOLDG')
        parts.push(toDecimalString(dec(v).dividedBy(dec(GRAMS_PER_TROY_OUNCE))));
      else if (GOLD_UNITS.includes(h.unit)) parts.push(v);
    } else if (goal.measure === 'stable_usdt') {
      if (h.assetClass === 'stable') parts.push(convert(v, h.unit, unit, snap.rates));
    } else if (goal.classes.includes(h.assetClass)) {
      parts.push(convert(v, h.unit, unit, snap.rates));
    }
  }
  return sum(parts);
}

export function evaluateGoal(
  goal: GoalSpec,
  holdings: readonly HoldingRef[],
  snap: SnapshotInput | null,
): GoalEvaluation {
  const unit = goalUnit(goal);
  const target = toDecimalString(dec(goal.amount));
  if (!snap) {
    return {
      status: 'no_data',
      unit,
      current: '0',
      target,
      pct: 0,
      ok: false,
      broken: false,
      freeAboveFloor: null,
      shortBy: null,
      toGo: null,
    };
  }
  const current = measure(goal, holdings, snap);
  const ok = cmp(current, target) >= 0;
  const pct = percent(current, target);
  if (goal.kind === 'floor') {
    return {
      status: ok ? 'safe' : 'below_floor',
      unit,
      current,
      target,
      pct,
      ok,
      broken: !ok,
      freeAboveFloor: ok ? sub(current, target) : null,
      shortBy: ok ? null : sub(target, current),
      toGo: null,
    };
  }
  return {
    status: ok ? 'reached' : 'in_progress',
    unit,
    current,
    target,
    pct,
    ok,
    broken: false,
    freeAboveFloor: null,
    shortBy: null,
    toGo: ok ? null : sub(target, current),
  };
}

export type CoachState =
  | { kind: 'no_goals' }
  | { kind: 'no_data' }
  | { kind: 'all_safe' }
  | { kind: 'floor_broken'; goalName: string };

/** One-sentence state for the coach line at the top of Goals. */
export function coachState(
  goals: readonly { name: string; kind: GoalKind; status: GoalStatus }[],
): CoachState {
  if (goals.length === 0) return { kind: 'no_goals' };
  const broken = goals.find((g) => g.kind === 'floor' && g.status === 'below_floor');
  if (broken) return { kind: 'floor_broken', goalName: broken.name };
  if (goals.every((g) => g.status === 'no_data')) return { kind: 'no_data' };
  return { kind: 'all_safe' };
}
