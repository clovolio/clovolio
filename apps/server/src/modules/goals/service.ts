import type { FastifyInstance } from 'fastify';
import {
  type AssetClass,
  type GoalKind,
  type GoalMeasure,
  MissingRateError,
  cmp,
  coachState,
  currentMonth,
  dec,
  evaluateGoal,
  fiatUnits,
  goalUnit,
  isDecimalString,
  targetPace,
} from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { badRequest, conflict, notFound } from '../../lib/errors.ts';
import { latestSaved } from '../checkins/repo.ts';
import { listHoldings } from '../platforms/repo.ts';
import { latestLessons } from '../notes/repo.ts';
import * as repo from './repo.ts';

export interface GoalInput {
  name: string;
  kind: GoalKind;
  measure: GoalMeasure;
  classes?: AssetClass[] | undefined;
  currency?: string | undefined;
  amount: string;
  targetMonth?: string | null | undefined;
}

/** Normalize and check a goal definition: measure decides the unit. */
function normalize(input: GoalInput) {
  const classes = input.measure === 'classes' ? [...new Set(input.classes ?? [])] : [];
  if (input.measure === 'classes' && classes.length === 0) {
    throw badRequest('classes_required', 'Pick at least one asset class.');
  }
  const currency = goalUnit({ measure: input.measure, currency: input.currency ?? '' });
  if (input.measure === 'classes' && !fiatUnits().includes(currency)) {
    throw badRequest('invalid_currency', 'Pick a currency for this goal.');
  }
  if (
    !isDecimalString(input.amount) ||
    !dec(input.amount).isPositive() ||
    dec(input.amount).isZero()
  ) {
    throw badRequest('invalid_amount', 'Enter an amount above zero.');
  }
  if (input.kind === 'floor' && input.targetMonth) {
    throw badRequest('floor_has_no_date', 'Floors do not have a target date.');
  }
  return { classes, currency };
}

export function goalService(app: FastifyInstance) {
  const { db, clock, config } = app.clovolio;

  return {
    /** Goals with their state in the latest saved check-in, plus the coach line state. */
    async list(householdId: string) {
      const [goals, holdings, latest, plans, lessons] = await Promise.all([
        repo.listGoals(db, householdId),
        listHoldings(db, householdId),
        latestSaved(db, householdId, 2),
        repo.openPlans(db, householdId),
        latestLessons(db, householdId),
      ]);
      const snap = latest[0] ?? null;
      const refs = holdings.map((h) => ({
        id: h.id,
        assetClass: h.asset_class as AssetClass,
        unit: h.unit,
      }));
      const items = goals.map((g) => {
        const spec = {
          kind: g.kind,
          measure: g.measure,
          classes: g.classes as AssetClass[],
          currency: g.currency,
          amount: g.amount,
        };
        let evaluation;
        try {
          evaluation = evaluateGoal(
            spec,
            refs,
            snap ? { values: snap.values, rates: snap.rates } : null,
          );
        } catch (e) {
          if (!(e instanceof MissingRateError)) throw e;
          evaluation = evaluateGoal(spec, refs, null);
        }
        // Dated targets: monthly amount needed and whether last month kept pace.
        let pace = null;
        if (g.kind === 'target' && g.target_month && snap && evaluation.status !== 'no_data') {
          let previousCurrent: string | null = null;
          const prev = latest[1];
          if (prev) {
            try {
              previousCurrent = evaluateGoal(spec, refs, {
                values: prev.values,
                rates: prev.rates,
              }).current;
            } catch (e) {
              if (!(e instanceof MissingRateError)) throw e;
            }
          }
          pace = targetPace({
            amount: g.amount,
            current: evaluation.current,
            previousCurrent,
            month: snap.month,
            targetMonth: g.target_month,
            unit: evaluation.unit,
          });
        }
        return {
          id: g.id,
          name: g.name,
          kind: g.kind,
          measure: g.measure,
          classes: g.classes as AssetClass[],
          currency: g.currency,
          amount: g.amount,
          targetMonth: g.target_month,
          sort: g.sort,
          version: g.version,
          evaluation,
          plan: plans.has(g.id)
            ? (() => {
                const p = plans.get(g.id)!;
                return {
                  month: p.month,
                  option: p.option,
                  details: JSON.parse(p.text) as Record<string, unknown>,
                };
              })()
            : null,
          lesson: lessons.get(g.id) ?? null,
          pace,
        };
      });
      return {
        latestMonth: snap?.month ?? null,
        coach: coachState(
          items.map((i) => ({ name: i.name, kind: i.kind, status: i.evaluation.status })),
        ),
        items,
      };
    },

    async create(householdId: string, input: GoalInput) {
      const { classes, currency } = normalize(input);
      const now = nowIso();
      const id = newId();
      await db.transaction().execute(async (trx) => {
        await repo.insertGoal(trx, {
          id,
          household_id: householdId,
          name: input.name.trim(),
          kind: input.kind,
          measure: input.measure,
          currency,
          amount: input.amount,
          target_month: input.kind === 'target' ? (input.targetMonth ?? null) : null,
          sort: await repo.nextGoalSort(trx, householdId),
          archived_at: null,
          created_at: now,
          updated_at: now,
        });
        await repo.replaceClasses(trx, householdId, id, classes, now);
      });
      return id;
    },

    async update(
      householdId: string,
      id: string,
      input: Partial<GoalInput> & { version: number; reason?: string | null | undefined },
    ) {
      const g = await repo.findGoal(db, householdId, id);
      if (!g) throw notFound('Goal');
      const existingClasses = (await repo.listGoals(db, householdId)).find((x) => x.id === id)!
        .classes as AssetClass[];
      const merged: GoalInput = {
        name: input.name ?? g.name,
        kind: input.kind ?? g.kind,
        measure: input.measure ?? g.measure,
        classes: input.classes ?? existingClasses,
        currency: input.currency ?? g.currency,
        amount: input.amount ?? g.amount,
        targetMonth: input.targetMonth === undefined ? g.target_month : input.targetMonth,
      };
      const { classes, currency } = normalize(merged);
      const now = nowIso();
      await db.transaction().execute(async (trx) => {
        const ok = await repo.updateGoal(trx, householdId, id, input.version, {
          name: merged.name.trim(),
          kind: merged.kind,
          measure: merged.measure,
          currency,
          amount: merged.amount,
          target_month: merged.kind === 'target' ? (merged.targetMonth ?? null) : null,
          updated_at: now,
        });
        if (!ok) throw conflict();
        await repo.replaceClasses(trx, householdId, id, classes, now);
        // Goal history: every change to amount, date or classes, with month and reason.
        const month = currentMonth(clock.now(), config.tz);
        const reason = input.reason?.trim() || null;
        const changes: {
          field: 'amount' | 'target_month' | 'classes';
          old: string | null;
          next: string | null;
        }[] = [];
        const newTarget = merged.kind === 'target' ? (merged.targetMonth ?? null) : null;
        if (cmp(merged.amount, g.amount) !== 0 || currency !== g.currency)
          changes.push({ field: 'amount', old: g.amount, next: merged.amount });
        if (newTarget !== g.target_month)
          changes.push({ field: 'target_month', old: g.target_month, next: newTarget });
        const oldClasses = [...existingClasses].sort().join(',');
        if (classes.slice().sort().join(',') !== oldClasses)
          changes.push({
            field: 'classes',
            old: oldClasses || null,
            next: classes.slice().sort().join(',') || null,
          });
        for (const ch of changes) {
          await trx
            .insertInto('goal_history')
            .values({
              id: newId(),
              goal_id: id,
              household_id: householdId,
              month,
              field: ch.field,
              old_value: ch.old,
              new_value: ch.next,
              reason,
              created_at: now,
              updated_at: now,
            })
            .execute();
        }
      });
    },

    async history(householdId: string, id: string) {
      if (!(await repo.findGoal(db, householdId, id))) throw notFound('Goal');
      const rows = await db
        .selectFrom('goal_history')
        .selectAll()
        .where('household_id', '=', householdId)
        .where('goal_id', '=', id)
        .orderBy('month', 'desc')
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .execute();
      return {
        items: rows.map((r) => ({
          id: r.id,
          month: r.month,
          field: r.field,
          oldValue: r.old_value,
          newValue: r.new_value,
          reason: r.reason,
          createdAt: r.created_at,
        })),
      };
    },

    /** Goals are archived, not deleted, so notes and history keep their reference. */
    async archive(householdId: string, id: string, version: number) {
      const g = await repo.findGoal(db, householdId, id);
      if (!g) throw notFound('Goal');
      const now = nowIso();
      if (
        !(await repo.updateGoal(db, householdId, id, version, {
          archived_at: now,
          updated_at: now,
        }))
      )
        throw conflict();
    },
  };
}
