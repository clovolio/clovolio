import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { newId, nowIso } from '@clovolio/db';
import { AppError, badRequest } from '../../lib/errors.ts';
import { MIN_PASSWORD_LENGTH, hashPassword } from '../../lib/password.ts';

export interface SetupInput {
  serverName: string;
  name: string;
  email: string;
  password: string;
  baseCurrency: string;
  language: 'en' | 'id';
}

/** First run: creates the household and its owner. Locked as soon as any user exists. */
export async function runSetup(app: FastifyInstance, input: SetupInput, ip: string) {
  const { db, audit, dialect } = app.clovolio;
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    throw badRequest('weak_password', `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  // Check before the (slow, memory-hungry) hash, so a locked server does no Argon2 work;
  // the transaction below checks again under the lock.
  const locked = async () => {
    app.log.warn({ ip }, 'setup attempted after setup was completed');
    await audit({ householdId: null, userId: null, action: 'setup.locked_attempt', meta: { ip } });
    return new AppError(403, 'setup_locked', 'This server is already set up. Log in instead.');
  };
  if (await db.selectFrom('users').select('id').limit(1).executeTakeFirst()) throw await locked();
  const pw = await hashPassword(input.password);
  const now = nowIso();
  const householdId = newId();
  const userId = newId();
  const created = await db.transaction().execute(async (trx) => {
    // Serialize concurrent setups: SQLite transactions are already exclusive for writes.
    if (dialect === 'postgres')
      await sql`lock table users in share row exclusive mode`.execute(trx);
    const existing = await trx.selectFrom('users').select('id').limit(1).executeTakeFirst();
    if (existing) return false;
    await trx
      .insertInto('households')
      .values({
        id: householdId,
        name: input.serverName.trim(),
        base_currency: input.baseCurrency,
        created_at: now,
        updated_at: now,
      })
      .execute();
    await trx
      .insertInto('users')
      .values({
        id: userId,
        household_id: householdId,
        email: input.email.trim().toLowerCase(),
        name: input.name.trim(),
        password_hash: pw.hash,
        password_params: pw.params,
        role: 'owner',
        language: input.language,
        totp_secret_enc: null,
        last_login_at: now,
        created_at: now,
        updated_at: now,
      })
      .execute();
    await trx.insertInto('kv').values({ key: 'setup_done', value: now, updated_at: now }).execute();
    return true;
  });
  if (!created) throw await locked();
  await audit({ householdId, userId, action: 'setup', meta: { ip } });
  return { householdId, userId };
}
