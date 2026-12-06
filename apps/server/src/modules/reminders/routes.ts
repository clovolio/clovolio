import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { Ok } from '../../lib/schemas.ts';
import { requireAuth, requireOwner, userOf } from '../../plugins/guards.ts';
import { isPushEndpoint, saveSubscription, vapidKeys } from '../../notifiers/push.ts';
import { badRequest } from '../../lib/errors.ts';
import { getSetting, putSetting } from '../settings/repo.ts';
import { REMINDER_DEFAULTS } from './service.ts';

const Reminders = Type.Object({
  monthly: Type.Boolean(),
  weekly: Type.Boolean(),
  cooling: Type.Boolean(),
});
const Sub = Type.Object({
  endpoint: Type.String({ pattern: /^https:\/\//.source, maxLength: 2048 }),
  keys: Type.Object({
    p256dh: Type.String({ maxLength: 256 }),
    auth: Type.String({ maxLength: 128 }),
  }),
});

export async function reminderRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const { db } = app.clovolio;

  r.get(
    '/reminders',
    { schema: { tags: ['reminders'], response: { 200: Reminders } }, preValidation: requireOwner },
    async (req) => getSetting(db, userOf(req).householdId, 'reminders', REMINDER_DEFAULTS),
  );

  r.put(
    '/reminders',
    {
      schema: { tags: ['reminders'], body: Reminders, response: { 200: Reminders } },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      await putSetting(db, hh, 'reminders', req.body);
      return getSetting(db, hh, 'reminders', REMINDER_DEFAULTS);
    },
  );

  r.get(
    '/push/key',
    {
      schema: { tags: ['reminders'], response: { 200: Type.Object({ publicKey: Type.String() }) } },
      preValidation: requireAuth,
    },
    async () => ({ publicKey: (await vapidKeys(db)).publicKey }),
  );

  r.post(
    '/push/subscriptions',
    {
      schema: { tags: ['reminders'], body: Sub, response: { 200: Ok } },
      preValidation: requireAuth,
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    },
    async (req) => {
      if (!isPushEndpoint(req.body.endpoint))
        throw badRequest('invalid_push_endpoint', 'This is not a browser push service address.');
      await saveSubscription(db, userOf(req).id, req.body);
      return { ok: true as const };
    },
  );

  r.delete(
    '/push/subscriptions',
    {
      schema: {
        tags: ['reminders'],
        body: Type.Object({ endpoint: Type.String({ maxLength: 2048 }) }),
        response: { 200: Ok },
      },
      preValidation: requireAuth,
    },
    async (req) => {
      await db
        .deleteFrom('push_subscriptions')
        .where('user_id', '=', userOf(req).id)
        .where('endpoint', '=', req.body.endpoint)
        .execute();
      return { ok: true as const };
    },
  );
}
