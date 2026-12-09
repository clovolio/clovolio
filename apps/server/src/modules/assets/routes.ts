import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import {
  ASSET_KINDS,
  type AssetKind,
  DEFAULT_ASSET_RATES,
  MissingRateError,
  add,
  assetCheckDue,
  compareMonths,
  convert,
  currentMonth,
  dec,
  getUnit,
} from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { badRequest, conflict, notFound } from '../../lib/errors.ts';
import {
  Decimal,
  ErrorBody,
  IdParams,
  MonthParam,
  Name,
  Ok,
  PositiveDecimal,
  UnitT,
  Version,
} from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';
import { findHousehold } from '../auth/repo.ts';
import { type LoadedAsset, loadAssets, valueAt } from './service.ts';

const Kind = Type.Enum([...ASSET_KINDS]);
const Source = Type.Enum(['purchase', 'check', 'typed']);
const Asset = Type.Object({
  id: Type.String(),
  name: Type.String(),
  kind: Kind,
  currency: Type.String(),
  ratePct: Decimal,
  acquiredMonth: Type.String(),
  soldMonth: Type.Union([Type.String(), Type.Null()]),
  version: Type.Integer(),
  /** Value this month, in the asset's currency; null once sold or before it was bought. */
  value: Type.Union([Decimal, Type.Null()]),
  /** The same in the base currency; null when a rate is missing. */
  valueBase: Type.Union([Decimal, Type.Null()]),
  /** The latest recorded value is a year old: ask whether it still holds. */
  checkDue: Type.Boolean(),
  values: Type.Array(Type.Object({ month: Type.String(), value: Decimal, source: Source })),
});

/**
 * Illiquid assets (house, car, business share…): owned, not spendable soon. Each keeps recorded
 * values (purchase, yearly checks, typed values); between them its value follows a yearly rate.
 * Goals never count them.
 */
export async function assetRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const { db, clock, config } = app.clovolio;
  const now = () => currentMonth(clock.now(), config.tz);

  function checkValue(value: string, currency: string) {
    if (dec(value).lte(0)) throw badRequest('invalid_amount', 'Enter an amount above zero.');
    const places = value.includes('.') ? value.split('.')[1]!.length : 0;
    if (places > getUnit(currency).decimals)
      throw badRequest('invalid_amount', 'Too many decimals for this currency.');
  }
  function checkRate(rate: string) {
    if (dec(rate).lte(-100) || dec(rate).gt(1000))
      throw badRequest('invalid_rate', 'Enter a yearly change above -100 %.');
  }
  function notFuture(month: string) {
    if (compareMonths(month, now()) > 0)
      throw badRequest('future_month', 'Pick this month or an earlier one.');
  }
  async function find(householdId: string, id: string): Promise<LoadedAsset> {
    const a = (await loadAssets(db, householdId)).find((x) => x.id === id);
    if (!a) throw notFound('Asset');
    return a;
  }

  r.get(
    '/assets',
    {
      schema: {
        tags: ['assets'],
        response: {
          200: Type.Object({
            baseCurrency: Type.String(),
            month: Type.String(),
            /** Every asset held this month, in the base currency. */
            totalBase: Decimal,
            items: Type.Array(Asset),
          }),
        },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      const [house, assets, rates] = await Promise.all([
        findHousehold(db, hh),
        loadAssets(db, hh),
        app.clovolio.prices.cachedRates(),
      ]);
      const base = house.base_currency;
      const month = now();
      let totalBase = '0';
      const items = assets.map((a) => {
        const value = valueAt(a, month);
        let valueBase: string | null = null;
        if (value !== null) {
          try {
            valueBase = convert(value, a.currency, base, rates);
            totalBase = add(totalBase, valueBase);
          } catch (e) {
            if (!(e instanceof MissingRateError)) throw e;
          }
        }
        return {
          id: a.id,
          name: a.name,
          kind: a.kind as AssetKind,
          currency: a.currency,
          ratePct: a.ratePct,
          acquiredMonth: a.acquiredMonth,
          soldMonth: a.soldMonth,
          version: a.version,
          value,
          valueBase,
          checkDue: assetCheckDue(a, month),
          values: a.values.map((v) => ({
            month: v.month,
            value: v.value,
            source: v.source as 'purchase' | 'check' | 'typed',
          })),
        };
      });
      return { baseCurrency: base, month, totalBase, items };
    },
  );

  r.post(
    '/assets',
    {
      schema: {
        tags: ['assets'],
        body: Type.Object({
          name: Name,
          kind: Kind,
          currency: UnitT,
          /** Yearly change in percent; the kind's default when left out. */
          ratePct: Type.Optional(Decimal),
          acquiredMonth: MonthParam,
          /** What it cost, or what it was worth that month. */
          value: PositiveDecimal,
        }),
        response: { 201: Type.Object({ id: Type.String() }), 400: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req, reply) => {
      const b = req.body;
      const hh = userOf(req).householdId;
      const ratePct = b.ratePct ?? DEFAULT_ASSET_RATES[b.kind];
      checkRate(ratePct);
      checkValue(b.value, b.currency);
      notFuture(b.acquiredMonth);
      const ts = nowIso();
      const id = newId();
      const common = { household_id: hh, created_at: ts, updated_at: ts };
      await db.transaction().execute(async (trx) => {
        await trx
          .insertInto('assets')
          .values({
            ...common,
            id,
            name: b.name.trim(),
            kind: b.kind,
            currency: b.currency,
            rate_pct: ratePct,
            acquired_month: b.acquiredMonth,
            sold_month: null,
          })
          .execute();
        await trx
          .insertInto('asset_values')
          .values({
            ...common,
            id: newId(),
            asset_id: id,
            month: b.acquiredMonth,
            value: b.value,
            source: 'purchase',
          })
          .execute();
      });
      return reply.status(201).send({ id });
    },
  );

  r.patch(
    '/assets/:id',
    {
      schema: {
        tags: ['assets'],
        params: IdParams,
        body: Type.Object({
          version: Version,
          name: Type.Optional(Name),
          kind: Type.Optional(Kind),
          ratePct: Type.Optional(Decimal),
          /** The month it was sold (no value from then on); null when it is held again. */
          soldMonth: Type.Optional(Type.Union([MonthParam, Type.Null()])),
        }),
        response: { 200: Ok, 400: ErrorBody, 404: ErrorBody, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const b = req.body;
      const a = await find(userOf(req).householdId, req.params.id);
      if (b.ratePct !== undefined) checkRate(b.ratePct);
      if (b.soldMonth) {
        notFuture(b.soldMonth);
        if (compareMonths(b.soldMonth, a.acquiredMonth) <= 0)
          throw badRequest('invalid_month', 'Pick a month after it was bought.');
      }
      const res = await db
        .updateTable('assets')
        .set({
          updated_at: nowIso(),
          version: b.version + 1,
          ...(b.name ? { name: b.name.trim() } : {}),
          ...(b.kind ? { kind: b.kind } : {}),
          ...(b.ratePct !== undefined ? { rate_pct: b.ratePct } : {}),
          ...(b.soldMonth !== undefined ? { sold_month: b.soldMonth } : {}),
        })
        .where('id', '=', a.id)
        .where('version', '=', b.version)
        .executeTakeFirst();
      if (Number(res.numUpdatedRows) !== 1) throw conflict();
      return { ok: true as const };
    },
  );

  r.delete(
    '/assets/:id',
    {
      schema: { tags: ['assets'], params: IdParams, response: { 200: Ok, 404: ErrorBody } },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      const a = await find(hh, req.params.id);
      await db.transaction().execute(async (trx) => {
        await trx.deleteFrom('asset_values').where('asset_id', '=', a.id).execute();
        await trx.deleteFrom('assets').where('id', '=', a.id).execute();
      });
      return { ok: true as const };
    },
  );

  r.put(
    '/assets/:id/values/:month',
    {
      schema: {
        tags: ['assets'],
        params: Type.Object({ id: Type.String(), month: MonthParam }),
        body: Type.Object({
          value: PositiveDecimal,
          /** 'check': confirmed at the yearly check; 'typed': a new value (appraisal, offer…). */
          source: Type.Enum(['check', 'typed']),
        }),
        response: { 200: Ok, 400: ErrorBody, 404: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      const a = await find(hh, req.params.id);
      const { month } = req.params;
      notFuture(month);
      checkValue(req.body.value, a.currency);
      if (compareMonths(month, a.acquiredMonth) < 0)
        throw badRequest('invalid_month', 'Pick a month from when it was bought.');
      if (a.soldMonth && compareMonths(month, a.soldMonth) >= 0)
        throw badRequest('invalid_month', 'Pick a month before it was sold.');
      const existing = a.values.find((v) => v.month === month);
      const ts = nowIso();
      if (existing) {
        await db
          .updateTable('asset_values')
          .set({
            value: req.body.value,
            // The purchase stays the purchase, even when its value is corrected.
            ...(existing.source === 'purchase' ? {} : { source: req.body.source }),
            updated_at: ts,
          })
          .where('id', '=', existing.id)
          .execute();
      } else {
        await db
          .insertInto('asset_values')
          .values({
            id: newId(),
            household_id: hh,
            asset_id: a.id,
            month,
            value: req.body.value,
            source: req.body.source,
            created_at: ts,
            updated_at: ts,
          })
          .execute();
      }
      return { ok: true as const };
    },
  );

  r.delete(
    '/assets/:id/values/:month',
    {
      schema: {
        tags: ['assets'],
        params: Type.Object({ id: Type.String(), month: MonthParam }),
        response: { 200: Ok, 400: ErrorBody, 404: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const a = await find(userOf(req).householdId, req.params.id);
      const v = a.values.find((x) => x.month === req.params.month);
      if (!v) throw notFound('Value');
      if (v.source === 'purchase')
        throw badRequest('purchase_value', 'Change the purchase value instead of removing it.');
      await db.deleteFrom('asset_values').where('id', '=', v.id).execute();
      return { ok: true as const };
    },
  );
}
