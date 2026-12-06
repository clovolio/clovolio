import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { compareMonths, currentMonth } from '@clovolio/core';
import { badRequest, notFound } from '../../lib/errors.ts';
import { ErrorBody, MonthParam } from '../../lib/schemas.ts';
import { requireAuth, requireOwner, userOf } from '../../plugins/guards.ts';
import { visibility } from '../../lib/visibility.ts';
import { findGoal } from '../goals/repo.ts';
import { insertNote, listNotes } from './repo.ts';

const Note = Type.Object({
  id: Type.String(),
  goalId: Type.Union([Type.String(), Type.Null()]),
  goalName: Type.Union([Type.String(), Type.Null()]),
  month: Type.String(),
  kind: Type.Enum(['lesson', 'note']),
  text: Type.String(),
  createdAt: Type.String(),
});

/** Notes and lessons (doc 06 §8). Lessons are written by realign; notes by hand. */
export async function noteRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();

  r.get(
    '/notes',
    {
      schema: {
        tags: ['notes'],
        querystring: Type.Object({
          cursor: Type.Optional(Type.String({ maxLength: 100 })),
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 50 })),
        }),
        response: {
          200: Type.Object({
            items: Type.Array(Note),
            nextCursor: Type.Union([Type.String(), Type.Null()]),
          }),
        },
      },
      preValidation: requireAuth,
    },
    async (req) => {
      // Viewers see notes and lessons only when the owner shares them (doc 01 §7.2).
      if (!(await visibility(app, req)).notes) return { items: [], nextCursor: null };
      const page = await listNotes(app.clovolio.db, userOf(req).householdId, {
        cursor: req.query.cursor,
        limit: req.query.limit ?? 50,
      });
      return {
        items: page.items.map((n) => ({
          id: n.id,
          goalId: n.goal_id,
          goalName: n.goal_name ?? null,
          month: n.month,
          kind: n.kind,
          text: n.text,
          createdAt: n.created_at,
        })),
        nextCursor: page.nextCursor,
      };
    },
  );

  r.post(
    '/notes',
    {
      schema: {
        tags: ['notes'],
        body: Type.Object({
          month: MonthParam,
          text: Type.String({ minLength: 1, maxLength: 1000 }),
          goalId: Type.Optional(Type.Union([Type.String(), Type.Null()])),
        }),
        response: { 201: Type.Object({ id: Type.String() }), 400: ErrorBody, 404: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req, reply) => {
      const { db, clock, config } = app.clovolio;
      const hh = userOf(req).householdId;
      if (compareMonths(req.body.month, currentMonth(clock.now(), config.tz)) > 0)
        throw badRequest('future_month', 'Notes cannot be for a future month.');
      if (req.body.goalId && !(await findGoal(db, hh, req.body.goalId))) throw notFound('Goal');
      const id = await insertNote(db, hh, {
        goalId: req.body.goalId ?? null,
        month: req.body.month,
        kind: 'note',
        text: req.body.text.trim(),
      });
      return reply.status(201).send({ id });
    },
  );
}
