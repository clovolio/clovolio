import type { FastifyInstance } from 'fastify';
import {
  type AssetClass,
  type GoalSpec,
  MissingRateError,
  addMonths,
  change,
  classifyMoves,
  compareMonths,
  convert,
  currentMonth,
  dec,
  evaluateGoal,
  getUnit,
  isDecimalString,
  isUnitCode,
  mergeRates,
  realignOptions,
  requiredRateUnits,
  snapshotTotals,
} from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors.ts';
import { findHousehold } from '../auth/repo.ts';
import { listGoals } from '../goals/repo.ts';
import { insertNote, latestLessons } from '../notes/repo.ts';
import { listHoldings, listPlatforms } from '../platforms/repo.ts';
import { platformService } from '../platforms/service.ts';
import { displayCurrencies } from '../settings/repo.ts';
import * as repo from './repo.ts';

export type RateSource = 'provider' | 'history' | 'manual';

export interface DraftInput {
  version?: number | undefined;
  note?: string | null | undefined;
  values: Record<string, string>;
  rates: Record<string, string>;
  rateSources?: Record<string, RateSource> | undefined;
}

export interface PlanInput {
  goalId: string;
  option: 'move' | 'save' | 'lower';
  months?: number | undefined;
  note: string;
}

export interface SaveInput {
  version: number;
  moves?: Record<string, string> | undefined;
  plans?: PlanInput[] | undefined;
}

/** How many months back the "add a past month" picker offers. */
export const PAST_MONTHS = 36;

function decimals(s: string): number {
  return s.includes('.') ? s.split('.')[1]!.length : 0;
}

/** While a saved month is being edited, its saved state is kept here so the edit can be cancelled. */
interface EditBackup {
  savedAt: string | null;
  note: string | null;
  values: { holding_id: string; amount: string }[];
  rates: { unit: string; usd_per_unit: string; source: 'provider' | 'history' | 'manual' }[];
  moves: { id: string; holding_id: string; source: string; amount: string }[];
}

export function checkinService(app: FastifyInstance) {
  const { db, clock, config, prices, audit } = app.clovolio;
  const editKey = (householdId: string, month: string) => `checkin.edit.${householdId}.${month}`;
  /** Goals that already have a realign plan for this month (a corrected month keeps them). */
  async function plannedGoals(householdId: string, month: string): Promise<Set<string>> {
    const rows = await db
      .selectFrom('goal_plans')
      .select('goal_id')
      .where('household_id', '=', householdId)
      .where('month', '=', month)
      .execute();
    return new Set(rows.map((x) => x.goal_id));
  }
  async function editBackup(householdId: string, month: string): Promise<EditBackup | null> {
    const row = await db
      .selectFrom('kv')
      .select('value')
      .where('key', '=', editKey(householdId, month))
      .executeTakeFirst();
    return row ? (JSON.parse(row.value) as EditBackup) : null;
  }
  const platforms = platformService(app);
  const thisMonth = () => currentMonth(clock.now(), config.tz);

  function safeTotal(
    holdings: Awaited<ReturnType<typeof listHoldings>>,
    snap: { values: Record<string, string>; rates: Record<string, string> },
    base: string,
  ) {
    try {
      return snapshotTotals(
        holdings.map((h) => ({
          id: h.id,
          platformId: h.platform_id,
          assetClass: h.asset_class as AssetClass,
          unit: h.unit,
        })),
        snap.values,
        snap.rates,
        base,
      ).total;
    } catch (e) {
      if (e instanceof MissingRateError) return null;
      throw e;
    }
  }

  /** Any month up to the current one; earlier months are "backfilled". */
  function assertMonthAllowed(month: string) {
    if (compareMonths(month, thisMonth()) > 0)
      throw badRequest('future_month', 'You cannot check in a future month.');
  }

  async function validateDraft(householdId: string, input: DraftInput) {
    const [holdings, plats] = await Promise.all([
      listHoldings(db, householdId),
      listPlatforms(db, householdId),
    ]);
    const openPlatforms = new Set(plats.filter((p) => p.status === 'open').map((p) => p.id));
    const byId = new Map(holdings.map((h) => [h.id, h]));
    const problems: { field: string; code: string }[] = [];
    for (const [id, amount] of Object.entries(input.values)) {
      const h = byId.get(id);
      if (!h || h.status !== 'open' || !openPlatforms.has(h.platform_id))
        problems.push({ field: `values.${id}`, code: 'unknown_holding' });
      else if (!isDecimalString(amount) || dec(amount).isNegative())
        problems.push({ field: `values.${id}`, code: 'invalid_amount' });
      else if (decimals(amount) > getUnit(h.unit).decimals)
        problems.push({ field: `values.${id}`, code: 'too_many_decimals' });
    }
    for (const [unit, rate] of Object.entries(input.rates)) {
      if (!isUnitCode(unit)) problems.push({ field: `rates.${unit}`, code: 'unknown_unit' });
      else if (!isDecimalString(rate) || !dec(rate).isPositive() || dec(rate).isZero())
        problems.push({ field: `rates.${unit}`, code: 'invalid_rate' });
    }
    if (problems.length)
      throw badRequest('validation', 'Some amounts or rates are not valid.', problems);
  }

  /** Draft + goals + previous month, evaluated in core. Shared by review and save. */
  async function evaluateDraft(householdId: string, month: string, version: number) {
    const snap = await repo.getSnapshot(db, householdId, month);
    if (!snap) throw notFound('Check-in draft');
    if (snap.status === 'saved') throw conflict('already_saved', 'This month is already saved.');
    if (snap.version !== version) throw conflict();
    const [hh, holdings, goals, prev, lessons] = await Promise.all([
      findHousehold(db, householdId),
      listHoldings(db, householdId),
      listGoals(db, householdId),
      repo.previousSaved(db, householdId, month),
      latestLessons(db, householdId),
    ]);
    const base = hh.base_currency;
    const unitOf = new Map(holdings.map((h) => [h.id, h.unit]));
    const inUse = Object.entries(snap.values)
      .filter(([, a]) => !dec(a).isZero())
      .map(([id]) => unitOf.get(id)!);
    const missing = requiredRateUnits(inUse, base).filter((u) => !snap.rates[u]);
    if (missing.length)
      throw new AppError(
        400,
        'missing_rates',
        'Add a rate for every currency or coin in this check-in.',
        { units: missing },
      );

    const refs = holdings.map((h) => ({
      id: h.id,
      assetClass: h.asset_class as AssetClass,
      unit: h.unit,
    }));
    const total = safeTotal(holdings, snap, base);
    const prevTotal = prev ? safeTotal(holdings, prev, base) : null;
    const evaluated = goals.map((g) => {
      const spec: GoalSpec = {
        kind: g.kind,
        measure: g.measure,
        classes: g.classes as AssetClass[],
        currency: g.currency,
        amount: g.amount,
      };
      const evaluation = evaluateGoal(spec, refs, { values: snap.values, rates: snap.rates });
      // The same goal at the previous saved month (its frozen rates), to show what changed.
      let previous: { month: string; current: string; change: ReturnType<typeof change> } | null =
        null;
      if (prev) {
        try {
          const before = evaluateGoal(spec, refs, {
            values: prev.values,
            rates: prev.rates,
          }).current;
          previous = {
            month: prev.month,
            current: before,
            change: change(evaluation.current, before),
          };
        } catch (err) {
          if (!(err instanceof MissingRateError)) throw err;
        }
      }
      return {
        goal: g,
        spec,
        evaluation,
        previous,
        lesson: lessons.get(g.id) ?? null,
        realign: evaluation.broken
          ? realignOptions({
              goal: spec,
              current: evaluation.current,
              holdings: refs,
              values: snap.values,
              rates: snap.rates,
              base,
              month,
              targetMonth: g.target_month,
            })
          : null,
      };
    });
    const newHoldings = prev
      ? holdings
          .filter((h) => {
            const now = snap.values[h.id];
            const before = prev.values[h.id];
            return (
              now !== undefined &&
              !dec(now).isZero() &&
              (before === undefined || dec(before).isZero())
            );
          })
          .map((h) => {
            let baseValue: string | null = null;
            try {
              baseValue = convert(snap.values[h.id]!, h.unit, base, snap.rates);
            } catch (e) {
              if (!(e instanceof MissingRateError)) throw e;
            }
            return {
              id: h.id,
              name: h.name,
              assetClass: h.asset_class as AssetClass,
              unit: h.unit,
              amount: snap.values[h.id]!,
              baseValue,
            };
          })
      : [];
    return { snap, base, holdings, refs, prev, total, prevTotal, evaluated, newHoldings };
  }

  return {
    async list(householdId: string, cursor: string | undefined, limit: number) {
      const hh = await findHousehold(db, householdId);
      const holdings = await listHoldings(db, householdId);
      const page = await repo.listCheckins(db, householdId, { cursor, limit });
      const prefix = editKey(householdId, '');
      const [editingRows, editedRows] = await Promise.all([
        db.selectFrom('kv').select('key').where('key', 'like', `${prefix}%`).execute(),
        db
          .selectFrom('audit_log')
          .select('meta')
          .where('household_id', '=', householdId)
          .where('action', '=', 'checkin.edited')
          .execute(),
      ]);
      const editing = new Set(editingRows.map((x) => x.key.slice(prefix.length)));
      const edited = new Set(
        editedRows.map((x) => (JSON.parse(x.meta ?? '{}') as { month?: string }).month),
      );
      return {
        items: page.items.map((s) => ({
          month: s.month,
          status: s.status,
          origin: s.origin,
          savedAt: s.savedAt,
          version: s.version,
          total: safeTotal(holdings, s, hh.base_currency),
          edited: edited.has(s.month),
          editing: editing.has(s.month),
        })),
        nextCursor: page.nextCursor,
      };
    },

    async get(householdId: string, month: string) {
      const snap = await repo.getSnapshot(db, householdId, month);
      if (!snap) throw notFound('Check-in');
      const [hh, holdings] = await Promise.all([
        findHousehold(db, householdId),
        listHoldings(db, householdId),
      ]);
      return { ...snap, total: safeTotal(holdings, snap, hh.base_currency) };
    },

    /** Everything the check-in screen needs, for the current or a past month. */
    async form(householdId: string, month: string) {
      assertMonthAllowed(month);
      const now = thisMonth();
      const isPast = compareMonths(month, now) < 0;
      if (!isPast)
        await Promise.race([
          prices.refreshCrypto().catch(() => 'failed'),
          new Promise((r) => setTimeout(r, 4000)),
        ]);
      const [snap, prev, list, cached, saved] = await Promise.all([
        repo.getSnapshot(db, householdId, month),
        repo.previousSaved(db, householdId, month),
        platforms.list(householdId),
        prices.cachedRates(),
        repo.savedMonths(db, householdId),
      ]);
      const units = [
        ...new Set([
          list.baseCurrency,
          ...list.items.flatMap((p) => p.holdings.map((h) => h.unit)),
        ]),
      ];
      const history = isPast ? await prices.history(month, units) : { rates: {}, sources: {} };
      const savedSet = new Set(saved);
      const availableMonths: string[] = [];
      for (let i = 0; i <= PAST_MONTHS; i++) {
        const m = addMonths(now, -i);
        if (!savedSet.has(m)) availableMonths.push(m);
      }
      return {
        month,
        currentMonth: now,
        origin: isPast ? ('backfilled' as const) : ('live' as const),
        baseCurrency: list.baseCurrency,
        checkin: snap,
        previous: prev ? { month: prev.month, values: prev.values, rates: prev.rates } : null,
        platforms: list.items,
        cachedRates: isPast ? {} : cached,
        historyRates: history.rates,
        historySources: history.sources,
        availableMonths,
        editing: !!(await editBackup(householdId, month)),
      };
    },

    async saveDraft(householdId: string, month: string, input: DraftInput) {
      assertMonthAllowed(month);
      await validateDraft(householdId, input);
      const existing = await repo.findCheckin(db, householdId, month);
      if (existing?.status === 'saved')
        throw conflict('already_saved', 'This month is already saved.');
      if (existing && input.version !== existing.version) throw conflict();
      const now = nowIso();
      const origin =
        compareMonths(month, thisMonth()) < 0 ? ('backfilled' as const) : ('live' as const);
      return db.transaction().execute(async (trx) => {
        let id: string;
        let version: number;
        if (existing) {
          const r = await trx
            .updateTable('checkins')
            .set({ note: input.note ?? null, updated_at: now, version: existing.version + 1 })
            .where('id', '=', existing.id)
            .where('version', '=', existing.version)
            .executeTakeFirst();
          if (Number(r.numUpdatedRows) !== 1) throw conflict();
          id = existing.id;
          version = existing.version + 1;
          await trx.deleteFrom('checkin_values').where('checkin_id', '=', id).execute();
          await trx.deleteFrom('checkin_rates').where('checkin_id', '=', id).execute();
        } else {
          id = newId();
          version = 1;
          await trx
            .insertInto('checkins')
            .values({
              id,
              household_id: householdId,
              month,
              note: input.note ?? null,
              status: 'draft',
              origin,
              saved_at: null,
              created_at: now,
              updated_at: now,
            })
            .execute();
        }
        const common = {
          checkin_id: id,
          household_id: householdId,
          created_at: now,
          updated_at: now,
        };
        const values = Object.entries(input.values);
        if (values.length)
          await trx
            .insertInto('checkin_values')
            .values(values.map(([holding_id, amount]) => ({ ...common, holding_id, amount })))
            .execute();
        const rates = Object.entries(input.rates);
        if (rates.length) {
          await trx
            .insertInto('checkin_rates')
            .values(
              rates.map(([unit, usd_per_unit]) => ({
                ...common,
                unit,
                usd_per_unit,
                source: input.rateSources?.[unit] ?? ('manual' as const),
              })),
            )
            .execute();
        }
        return { month, status: 'draft' as const, version };
      });
    },

    /** Review step: totals, change, every goal's state, realign options and new holdings. */
    async review(householdId: string, month: string, version: number) {
      const e = await evaluateDraft(householdId, month, version);
      const planned = await plannedGoals(householdId, month);
      return {
        month,
        origin: e.snap.origin,
        baseCurrency: e.base,
        total: e.total,
        previousMonth: e.prev?.month ?? null,
        change: e.total !== null ? change(e.total, e.prevTotal) : null,
        goals: e.evaluated.map((x) => ({
          id: x.goal.id,
          name: x.goal.name,
          kind: x.goal.kind,
          measure: x.goal.measure,
          classes: x.goal.classes as AssetClass[],
          currency: x.goal.currency,
          amount: x.goal.amount,
          evaluation: x.evaluation,
          previous: x.previous,
          planned: planned.has(x.goal.id),
          realign: x.realign,
          lesson: x.lesson,
        })),
        newHoldings: e.newHoldings,
        moveSources: e.holdings
          .filter((h) => e.prev?.values[h.id] !== undefined && !dec(e.prev.values[h.id]!).isZero())
          .map((h) => ({
            id: h.id,
            name: h.name,
            assetClass: h.asset_class as AssetClass,
            platformId: h.platform_id,
          })),
      };
    },

    /**
     * Freeze the month. Every broken floor needs a realign plan with a note;
     * moves record where new holdings' money came from. One transaction.
     */
    async save(householdId: string, month: string, input: SaveInput, userId: string | null = null) {
      const e = await evaluateDraft(householdId, month, input.version);
      const editing = await editBackup(householdId, month);
      // A corrected month keeps the realign plans made when it was first saved.
      const planned = await plannedGoals(householdId, month);
      const newIds = new Set(e.newHoldings.map((h) => h.id));
      const moves = Object.entries(input.moves ?? {});
      for (const [holdingId] of moves)
        if (!newIds.has(holdingId))
          throw badRequest('invalid_move', 'Only new holdings can have a money source.', {
            holdingId,
          });
      try {
        classifyMoves(
          moves.map(([holdingId, source]) => ({
            holdingId,
            source,
            baseValue: e.newHoldings.find((h) => h.id === holdingId)!.baseValue ?? '0',
          })),
          e.refs,
        );
      } catch (err) {
        throw badRequest('invalid_move', (err as Error).message);
      }

      const broken = e.evaluated.filter((x) => x.evaluation.broken && !planned.has(x.goal.id));
      const plans = new Map((input.plans ?? []).map((p) => [p.goalId, p]));
      const missingPlans = broken.filter((x) => !plans.has(x.goal.id)).map((x) => x.goal.id);
      if (missingPlans.length)
        throw new AppError(400, 'realign_required', 'A floor broke: choose a realign plan first.', {
          goalIds: missingPlans,
        });
      for (const p of plans.values()) {
        const x = broken.find((b) => b.goal.id === p.goalId);
        if (!x)
          throw badRequest('plan_not_needed', 'This goal is not below its floor.', {
            goalId: p.goalId,
          });
        if (p.note.trim().length < 3)
          throw badRequest('note_required', 'Write a short note about what happened.', {
            goalId: p.goalId,
          });
      }
      const now = nowIso();
      const display = await displayCurrencies(db, householdId);
      const cached = await prices.cachedRates();
      // Also freeze display currencies (when known) so old months show the same in every currency.
      const extra: Record<string, string> = {};
      for (const u of [e.base, ...display])
        if (u !== 'USD' && !e.snap.rates[u] && cached[u]) extra[u] = cached[u]!;

      await db.transaction().execute(async (trx) => {
        const r = await trx
          .updateTable('checkins')
          .set({ status: 'saved', saved_at: now, updated_at: now, version: input.version + 1 })
          .where('id', '=', e.snap.id)
          .where('version', '=', input.version)
          .executeTakeFirst();
        if (Number(r.numUpdatedRows) !== 1) throw conflict();
        const common = {
          checkin_id: e.snap.id,
          household_id: householdId,
          created_at: now,
          updated_at: now,
        };
        const extras = Object.entries(mergeRates(extra));
        if (extras.length)
          await trx
            .insertInto('checkin_rates')
            .values(
              extras.map(([unit, usd_per_unit]) => ({
                ...common,
                unit,
                usd_per_unit,
                source: 'provider' as const,
              })),
            )
            .execute();
        if (moves.length) {
          await trx
            .insertInto('checkin_moves')
            .values(
              moves.map(([holding_id, source]) => ({
                ...common,
                id: newId(),
                holding_id,
                source,
                amount: e.snap.values[holding_id]!,
              })),
            )
            .execute();
        }
        for (const x of broken) {
          const p = plans.get(x.goal.id)!;
          const ro =
            p.months && p.months !== x.realign!.save.months
              ? realignOptions({
                  goal: x.spec,
                  current: x.evaluation.current,
                  holdings: e.refs,
                  values: e.snap.values,
                  rates: e.snap.rates,
                  base: e.base,
                  month,
                  months: p.months,
                })
              : x.realign!;
          const details =
            p.option === 'move'
              ? { amount: ro.move.amount, unit: x.evaluation.unit, holdingId: ro.move.holdingId }
              : p.option === 'save'
                ? {
                    perMonth: ro.save.perMonth,
                    unit: x.evaluation.unit,
                    months: ro.save.months,
                    backBy: ro.save.backBy,
                  }
                : { newAmount: ro.lower.newAmount, unit: x.evaluation.unit };
          await trx
            .insertInto('goal_plans')
            .values({
              id: newId(),
              goal_id: x.goal.id,
              household_id: householdId,
              month,
              option: p.option,
              months: p.option === 'save' ? ro.save.months : null,
              text: JSON.stringify(details),
              resolved_at: null,
              created_at: now,
              updated_at: now,
            })
            .execute();
          await insertNote(trx, householdId, {
            goalId: x.goal.id,
            month,
            kind: 'lesson',
            text: p.note.trim(),
          });
          if (p.option === 'lower') {
            await trx
              .updateTable('goals')
              .set({ amount: ro.lower.newAmount, updated_at: now, version: x.goal.version + 1 })
              .where('id', '=', x.goal.id)
              .execute();
            await trx
              .insertInto('goal_history')
              .values({
                id: newId(),
                goal_id: x.goal.id,
                household_id: householdId,
                month,
                field: 'amount',
                old_value: x.goal.amount,
                new_value: ro.lower.newAmount,
                reason: p.note.trim(),
                created_at: now,
                updated_at: now,
              })
              .execute();
          }
        }
        // Plans end once their goal is no longer broken (only for the latest month).
        const later = await trx
          .selectFrom('checkins')
          .select('id')
          .where('household_id', '=', householdId)
          .where('status', '=', 'saved')
          .where('month', '>', month)
          .executeTakeFirst();
        if (!later) {
          const kept = e.evaluated.filter((x) => !x.evaluation.broken).map((x) => x.goal.id);
          if (kept.length)
            await trx
              .updateTable('goal_plans')
              .set({ resolved_at: now, updated_at: now })
              .where('goal_id', 'in', kept)
              .where('resolved_at', 'is', null)
              .execute();
        }
      });
      if (editing) {
        await db.deleteFrom('kv').where('key', '=', editKey(householdId, month)).execute();
        await audit({ householdId, userId, action: 'checkin.edited', meta: { month } });
      }
      // Floor alerts for viewers, only for the newest month (not when backfilling history).
      if (broken.length) {
        const [latest] = await repo.latestSaved(db, householdId, 1);
        if (latest?.month === month) {
          const { reminderService } = await import('../reminders/service.ts');
          await reminderService(app).floorsBroke(
            householdId,
            month,
            broken.map((x) => x.goal.name),
          );
        }
      }
      return { month, status: 'saved' as const, version: input.version + 1 };
    },

    /** Turn a saved month back into a draft to correct it; the saved state is kept to cancel. */
    async reopen(householdId: string, month: string, version: number) {
      const c = await repo.findCheckin(db, householdId, month);
      if (!c) throw notFound('Check-in');
      if (c.status !== 'saved') throw conflict('not_saved', 'This month is not saved.');
      if (c.version !== version) throw conflict();
      const now = nowIso();
      return db.transaction().execute(async (trx) => {
        const backup: EditBackup = {
          savedAt: c.saved_at,
          note: c.note,
          values: await trx
            .selectFrom('checkin_values')
            .select(['holding_id', 'amount'])
            .where('checkin_id', '=', c.id)
            .execute(),
          rates: await trx
            .selectFrom('checkin_rates')
            .select(['unit', 'usd_per_unit', 'source'])
            .where('checkin_id', '=', c.id)
            .execute(),
          moves: await trx
            .selectFrom('checkin_moves')
            .select(['id', 'holding_id', 'source', 'amount'])
            .where('checkin_id', '=', c.id)
            .execute(),
        };
        const r = await trx
          .updateTable('checkins')
          .set({ status: 'draft', updated_at: now, version: version + 1 })
          .where('id', '=', c.id)
          .where('version', '=', version)
          .executeTakeFirst();
        if (Number(r.numUpdatedRows) !== 1) throw conflict();
        // Where new money came from is asked again in the review.
        await trx.deleteFrom('checkin_moves').where('checkin_id', '=', c.id).execute();
        await trx.deleteFrom('kv').where('key', '=', editKey(householdId, month)).execute();
        await trx
          .insertInto('kv')
          .values({
            key: editKey(householdId, month),
            value: JSON.stringify(backup),
            updated_at: now,
          })
          .execute();
        return { month, status: 'draft' as const, version: version + 1 };
      });
    },

    /** Drop the changes made since reopening and put the saved month back exactly as it was. */
    async cancelEdit(householdId: string, month: string, version: number) {
      const c = await repo.findCheckin(db, householdId, month);
      if (!c) throw notFound('Check-in');
      const backup = c.status === 'draft' ? await editBackup(householdId, month) : null;
      if (!backup) throw conflict('not_editing', 'This month is not being edited.');
      if (c.version !== version) throw conflict();
      const now = nowIso();
      return db.transaction().execute(async (trx) => {
        const r = await trx
          .updateTable('checkins')
          .set({
            status: 'saved',
            saved_at: backup.savedAt,
            note: backup.note,
            updated_at: now,
            version: version + 1,
          })
          .where('id', '=', c.id)
          .where('version', '=', version)
          .executeTakeFirst();
        if (Number(r.numUpdatedRows) !== 1) throw conflict();
        const common = {
          checkin_id: c.id,
          household_id: householdId,
          created_at: now,
          updated_at: now,
        };
        for (const t of ['checkin_values', 'checkin_rates', 'checkin_moves'] as const)
          await trx.deleteFrom(t).where('checkin_id', '=', c.id).execute();
        if (backup.values.length)
          await trx
            .insertInto('checkin_values')
            .values(backup.values.map((v) => ({ ...common, ...v })))
            .execute();
        if (backup.rates.length)
          await trx
            .insertInto('checkin_rates')
            .values(backup.rates.map((v) => ({ ...common, ...v })))
            .execute();
        if (backup.moves.length)
          await trx
            .insertInto('checkin_moves')
            .values(backup.moves.map((v) => ({ ...common, ...v })))
            .execute();
        await trx.deleteFrom('kv').where('key', '=', editKey(householdId, month)).execute();
        return { month, status: 'saved' as const, version: version + 1 };
      });
    },
  };
}
