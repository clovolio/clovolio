/** Background jobs (doc 06 §10). Idempotent; each records its last run in kv. */
import type { FastifyInstance } from 'fastify';
import { nowIso } from '@clovolio/db';

export const JOBS = {
  prices: '*/10 * * * *',
  cleanup: '30 3 * * *',
} as const;

async function recordRun(app: FastifyInstance, name: string) {
  const { db } = app.clovolio;
  const now = nowIso();
  const key = `jobs.${name}.last`;
  const r = await db
    .updateTable('kv')
    .set({ value: now, updated_at: now })
    .where('key', '=', key)
    .executeTakeFirst();
  if (Number(r.numUpdatedRows) === 0)
    await db.insertInto('kv').values({ key, value: now, updated_at: now }).execute();
}

/** Delete expired sessions and invites. */
export async function cleanup(app: FastifyInstance) {
  const { db, clock } = app.clovolio;
  const now = clock.now().toISOString();
  await db.deleteFrom('sessions').where('expires_at', '<=', now).execute();
  await db
    .deleteFrom('invites')
    .where('expires_at', '<=', now)
    .where('accepted_at', 'is', null)
    .execute();
}

export function registerJobs(app: FastifyInstance) {
  const s = app.clovolio.ext.scheduler;
  if (!s) return;
  s.schedule('prices', JOBS.prices, async () => {
    await app.clovolio.prices.tick();
    await recordRun(app, 'prices');
  });
  s.schedule('cleanup', JOBS.cleanup, async () => {
    await cleanup(app);
    await recordRun(app, 'cleanup');
  });
  app.addHook('onClose', async () => s.stop());
}
