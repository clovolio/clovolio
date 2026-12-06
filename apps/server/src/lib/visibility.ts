import type { FastifyInstance, FastifyRequest } from 'fastify';
import { userOf } from '../plugins/guards.ts';
import { viewerSettings } from '../modules/settings/repo.ts';

/** What the requesting member may see. Owners see everything. */
export async function visibility(app: FastifyInstance, req: FastifyRequest) {
  const u = userOf(req);
  if (u.role === 'owner') return { amounts: true, notes: true };
  const v = await viewerSettings(app.clovolio.db, u.householdId);
  return { amounts: v.amounts, notes: v.notes };
}
