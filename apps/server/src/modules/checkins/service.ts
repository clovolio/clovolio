import type { FastifyInstance } from 'fastify';
import {
  MissingRateError,
  compareMonths,
  currentMonth,
  dec,
  getUnit,
  isDecimalString,
  isUnitCode,
  requiredRateUnits,
  snapshotTotals,
} from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors.ts';
import { findHousehold } from '../auth/repo.ts';
import { listHoldings, listPlatforms } from '../platforms/repo.ts';
import { platformService } from '../platforms/service.ts';
import * as repo from './repo.ts';

export interface DraftInput {
  version?: number | undefined;
  note?: string | null | undefined;
  values: Record<string, string>;
  rates: Record<string, string>;
}

function decimals(s: string): number {
  return s.includes('.') ? s.split('.')[1]!.length : 0;
}

export function checkinService(app: FastifyInstance) {
  const { db, clock, config } = app.clovolio;
  const platforms = platformService(app);

  async function totalOf(
    householdId: string,
    snap: repo.Snapshot,
    base: string,
  ): Promise<string | null> {
    const holdings = await listHoldings(db, householdId);
    try {
      return snapshotTotals(
        holdings.map((h) => ({
          id: h.id,
          platformId: h.platform_id,
          assetClass: h.asset_class as never,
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

  /** 0.1: only the current month can be checked in (past months arrive in 0.2). */
  function assertMonthAllowed(month: string) {
    const now = currentMonth(clock.now(), config.tz);
    if (compareMonths(month, now) > 0)
      throw badRequest('future_month', 'You cannot check in a future month.');
    if (month !== now)
      throw badRequest('month_not_allowed', 'Only the current month can be checked in for now.');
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
      if (!h || h.status !== 'open' || !openPlatforms.has(h.platform_id)) {
        problems.push({ field: `values.${id}`, code: 'unknown_holding' });
      } else if (!isDecimalString(amount) || dec(amount).isNegative()) {
        problems.push({ field: `values.${id}`, code: 'invalid_amount' });
      } else if (decimals(amount) > getUnit(h.unit).decimals) {
        problems.push({ field: `values.${id}`, code: 'too_many_decimals' });
      }
    }
    for (const [unit, rate] of Object.entries(input.rates)) {
      if (!isUnitCode(unit)) problems.push({ field: `rates.${unit}`, code: 'unknown_unit' });
      else if (!isDecimalString(rate) || !dec(rate).isPositive() || dec(rate).isZero()) {
        problems.push({ field: `rates.${unit}`, code: 'invalid_rate' });
      }
    }
    if (problems.length)
      throw badRequest('validation', 'Some amounts or rates are not valid.', problems);
    return byId;
  }

  return {
    async list(householdId: string, cursor: string | undefined, limit: number) {
      const hh = await findHousehold(db, householdId);
      const page = await repo.listCheckins(db, householdId, { cursor, limit });
      const items = [];
      for (const s of page.items) {
        items.push({
          month: s.month,
          status: s.status,
          origin: s.origin,
          savedAt: s.savedAt,
          version: s.version,
          total: await totalOf(householdId, s, hh.base_currency),
        });
      }
      return { items, nextCursor: page.nextCursor };
    },

    async get(householdId: string, month: string) {
      const snap = await repo.getSnapshot(db, householdId, month);
      if (!snap) throw notFound('Check-in');
      const hh = await findHousehold(db, householdId);
      return { ...snap, total: await totalOf(householdId, snap, hh.base_currency) };
    },

    /** Everything the check-in screen needs: draft (if any), last saved month, platforms, cached rates. */
    async form(householdId: string, month: string) {
      const [snap, saved, list, cached] = await Promise.all([
        repo.getSnapshot(db, householdId, month),
        repo.latestSaved(db, householdId, 13),
        platforms.list(householdId),
        repo.cachedRates(db),
      ]);
      const prev = saved.find((s) => compareMonths(s.month, month) < 0) ?? null;
      return {
        month,
        currentMonth: currentMonth(clock.now(), config.tz),
        baseCurrency: list.baseCurrency,
        checkin: snap,
        previous: prev ? { month: prev.month, values: prev.values, rates: prev.rates } : null,
        platforms: list.items,
        cachedRates: cached,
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
              origin: 'live',
              saved_at: null,
              created_at: now,
              updated_at: now,
            })
            .execute();
        }
        const values = Object.entries(input.values);
        if (values.length) {
          await trx
            .insertInto('checkin_values')
            .values(
              values.map(([holding_id, amount]) => ({
                checkin_id: id,
                holding_id,
                amount,
                household_id: householdId,
                created_at: now,
                updated_at: now,
              })),
            )
            .execute();
        }
        const rates = Object.entries(input.rates);
        if (rates.length) {
          await trx
            .insertInto('checkin_rates')
            .values(
              rates.map(([unit, usd_per_unit]) => ({
                checkin_id: id,
                unit,
                usd_per_unit,
                source: 'manual' as const,
                household_id: householdId,
                created_at: now,
                updated_at: now,
              })),
            )
            .execute();
        }
        return { month, status: 'draft' as const, version };
      });
    },

    /** Freeze the draft: every unit in use needs a rate (doc 01 §6: rates are frozen). */
    async save(householdId: string, month: string, version: number) {
      assertMonthAllowed(month);
      const snap = await repo.getSnapshot(db, householdId, month);
      if (!snap) throw notFound('Check-in draft');
      if (snap.status === 'saved') throw conflict('already_saved', 'This month is already saved.');
      if (snap.version !== version) throw conflict();
      const hh = await findHousehold(db, householdId);
      const holdings = await listHoldings(db, householdId);
      const unitOf = new Map(holdings.map((h) => [h.id, h.unit]));
      const inUse = Object.entries(snap.values)
        .filter(([, a]) => !dec(a).isZero())
        .map(([id]) => unitOf.get(id)!);
      const missing = requiredRateUnits(inUse, hh.base_currency).filter((u) => !snap.rates[u]);
      if (missing.length) {
        throw new AppError(
          400,
          'missing_rates',
          'Add a rate for every currency or coin in this check-in.',
          { units: missing },
        );
      }
      const now = nowIso();
      const r = await db
        .updateTable('checkins')
        .set({ status: 'saved', saved_at: now, updated_at: now, version: version + 1 })
        .where('id', '=', snap.id)
        .where('version', '=', version)
        .executeTakeFirst();
      if (Number(r.numUpdatedRows) !== 1) throw conflict();
      return { month, status: 'saved' as const, version: version + 1 };
    },
  };
}
