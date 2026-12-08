import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { compareMonths, currentMonth, dec, getUnit, isDecimalString } from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { badRequest, conflict, notFound } from '../../lib/errors.ts';
import {
  Decimal,
  ErrorBody,
  IdParams,
  MonthParam,
  Name,
  Ok,
  UnitT,
  Version,
} from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';

export const LIFE_CATEGORIES = ['house', 'vehicle', 'pilgrimage', 'education', 'other'] as const;
const Category = Type.Enum([...LIFE_CATEGORIES]);

const Event = Type.Object({
  id: Type.String(),
  month: Type.String(),
  name: Type.String(),
  category: Category,
  amount: Decimal,
  currency: Type.String(),
  version: Type.Integer(),
});

/**
 * Life events: money that left liquid net worth for a life goal, or a plain fact (amount 0) that
 * marks the month on the timeline. Past months only.
 */
export async function lifeEventRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const { db, clock, config } = app.clovolio;

  function check(month: string, amount: string, currency: string) {
    if (compareMonths(month, currentMonth(clock.now(), config.tz)) > 0)
      throw badRequest('future_month', 'Pick this month or an earlier one.');
    if (!isDecimalString(amount) || dec(amount).isNegative())
      throw badRequest('invalid_amount', 'Enter an amount of zero or more.');
    const places = amount.includes('.') ? amount.split('.')[1]!.length : 0;
    if (places > getUnit(currency).decimals)
      throw badRequest('invalid_amount', 'Too many decimals for this currency.');
  }

  r.get(
    '/life-events',
    {
      schema: {
        tags: ['life-events'],
        response: { 200: Type.Object({ items: Type.Array(Event) }) },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const rows = await db
        .selectFrom('life_events')
        .selectAll()
        .where('household_id', '=', userOf(req).householdId)
        .orderBy('month', 'desc')
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .execute();
      return {
        items: rows.map((e) => ({
          id: e.id,
          month: e.month,
          name: e.name,
          category: e.category as (typeof LIFE_CATEGORIES)[number],
          amount: e.amount,
          currency: e.currency,
          version: e.version,
        })),
      };
    },
  );

  r.post(
    '/life-events',
    {
      schema: {
        tags: ['life-events'],
        body: Type.Object({
          month: MonthParam,
          name: Name,
          category: Category,
          amount: Type.String({ maxLength: 64 }),
          currency: UnitT,
        }),
        response: { 201: Type.Object({ id: Type.String() }), 400: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req, reply) => {
      const b = req.body;
      const amount = b.amount.trim() || '0'; // empty: a fact
      check(b.month, amount, b.currency);
      const now = nowIso();
      const id = newId();
      await db
        .insertInto('life_events')
        .values({
          id,
          household_id: userOf(req).householdId,
          month: b.month,
          name: b.name.trim(),
          category: b.category,
          amount,
          currency: b.currency,
          created_at: now,
          updated_at: now,
        })
        .execute();
      return reply.status(201).send({ id });
    },
  );

  r.patch(
    '/life-events/:id',
    {
      schema: {
        tags: ['life-events'],
        params: IdParams,
        body: Type.Object({
          version: Version,
          month: Type.Optional(MonthParam),
          name: Type.Optional(Name),
          category: Type.Optional(Category),
          amount: Type.Optional(Type.String({ maxLength: 64 })),
          currency: Type.Optional(UnitT),
        }),
        response: { 200: Ok, 400: ErrorBody, 404: ErrorBody, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      const e = await db
        .selectFrom('life_events')
        .selectAll()
        .where('household_id', '=', hh)
        .where('id', '=', req.params.id)
        .executeTakeFirst();
      if (!e) throw notFound('Life event');
      const b = req.body;
      const amount = b.amount === undefined ? undefined : b.amount.trim() || '0';
      check(b.month ?? e.month, amount ?? e.amount, b.currency ?? e.currency);
      const res = await db
        .updateTable('life_events')
        .set({
          updated_at: nowIso(),
          version: b.version + 1,
          ...(b.month ? { month: b.month } : {}),
          ...(b.name ? { name: b.name.trim() } : {}),
          ...(b.category ? { category: b.category } : {}),
          ...(amount ? { amount } : {}),
          ...(b.currency ? { currency: b.currency } : {}),
        })
        .where('id', '=', e.id)
        .where('version', '=', b.version)
        .executeTakeFirst();
      if (Number(res.numUpdatedRows) !== 1) throw conflict();
      return { ok: true as const };
    },
  );

  r.delete(
    '/life-events/:id',
    {
      schema: { tags: ['life-events'], params: IdParams, response: { 200: Ok, 404: ErrorBody } },
      preValidation: requireOwner,
    },
    async (req) => {
      const res = await db
        .deleteFrom('life_events')
        .where('household_id', '=', userOf(req).householdId)
        .where('id', '=', req.params.id)
        .executeTakeFirst();
      if (Number(res.numDeletedRows) !== 1) throw notFound('Life event');
      return { ok: true as const };
    },
  );
}
