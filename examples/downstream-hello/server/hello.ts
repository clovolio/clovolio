/**
 * A downstream server plugin: one extra API route that reads core data through the public
 * context (app.clovolio) and core guards. Nothing here is imported by upstream.
 */
import { type ServerPlugin, requireAuth, userOf } from '@clovolio/server';
import { Type } from 'typebox';

export const helloPlugin: ServerPlugin = async (app) => {
  app.get(
    '/hello',
    {
      schema: {
        tags: ['hello'],
        response: { 200: Type.Object({ message: Type.String(), platforms: Type.Integer() }) },
      },
      preValidation: requireAuth,
    },
    async (req) => {
      const u = userOf(req);
      const rows = await app.clovolio.db
        .selectFrom('platforms')
        .select('id')
        .where('household_id', '=', u.householdId)
        .execute();
      return { message: `Hello, ${u.name}`, platforms: rows.length };
    },
  );
};

export const helloOptions = { plugins: [helloPlugin], features: { hello: true } };
