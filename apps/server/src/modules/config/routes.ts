import type { FastifyInstance } from 'fastify';
import { Type } from 'typebox';
import { httpWarning } from '../../config.ts';

const ConfigBody = Type.Object({
  version: Type.String(),
  features: Type.Record(Type.String(), Type.Boolean()),
  setupRequired: Type.Boolean(),
  serverName: Type.Union([Type.String(), Type.Null()]),
  httpWarning: Type.Boolean(),
  platformSources: Type.Array(Type.Object({ id: Type.String(), label: Type.String() })),
});

/** Public app config: the SPA renders only from this (doc 06 §5). Never contains secrets. */
export async function configRoutes(app: FastifyInstance): Promise<void> {
  app.get('/config', { schema: { tags: ['config'], response: { 200: ConfigBody } } }, async () => {
    const { db, features, config, ext } = app.clovolio;
    const hh = await db
      .selectFrom('households')
      .select('name')
      .orderBy('created_at')
      .executeTakeFirst();
    const anyUser = await db.selectFrom('users').select('id').limit(1).executeTakeFirst();
    return {
      version: config.version,
      features,
      setupRequired: !anyUser,
      serverName: hh?.name ?? null,
      httpWarning: httpWarning(config),
      platformSources: ext.platformSources.map(({ id, label }) => ({ id, label })),
    };
  });
}
