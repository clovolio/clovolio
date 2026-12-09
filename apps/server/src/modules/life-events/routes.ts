import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { compareMonths, currentMonth } from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { badRequest, conflict, notFound } from '../../lib/errors.ts';
import { ErrorBody, IdParams, MonthParam, Name, Ok, Version } from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';

const Event = Type.Object({
  id: Type.String(),
  month: Type.String(),
  name: Type.String(),
  version: Type.Integer(),
});

/**
 * Life events: what happened and when (a pilgrimage, a new baby, a move). They mark the month on
 * the timeline so a change reads as what it was. Past months only. What you own (a house, a car)
 * is an illiquid asset instead.
 */
export async function lifeEventRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const { db, clock, config } = app.clovolio;

  function notFuture(month: string) {
    if (compareMonths(month, currentMonth(clock.now(), config.tz)) > 0)
      throw badRequest('future_month', 'Pick this month or an earlier one.');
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
        .select(['id', 'month', 'name', 'version'])
        .where('household_id', '=', userOf(req).householdId)
        .orderBy('month', 'desc')
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .execute();
      return { items: rows };
    },
  );

  r.post(
    '/life-events',
    {
      schema: {
        tags: ['life-events'],
        body: Type.Object({ month: MonthParam, name: Name }),
        response: { 201: Type.Object({ id: Type.String() }), 400: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req, reply) => {
      const b = req.body;
      notFuture(b.month);
      const now = nowIso();
      const id = newId();
      await db
        .insertInto('life_events')
        .values({
          id,
          household_id: userOf(req).householdId,
          month: b.month,
          name: b.name.trim(),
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
        }),
        response: { 200: Ok, 400: ErrorBody, 404: ErrorBody, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      const e = await db
        .selectFrom('life_events')
        .select(['id'])
        .where('household_id', '=', hh)
        .where('id', '=', req.params.id)
        .executeTakeFirst();
      if (!e) throw notFound('Life event');
      const b = req.body;
      if (b.month) notFuture(b.month);
      const res = await db
        .updateTable('life_events')
        .set({
          updated_at: nowIso(),
          version: b.version + 1,
          ...(b.month ? { month: b.month } : {}),
          ...(b.name ? { name: b.name.trim() } : {}),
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
