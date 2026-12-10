/** Two-step login: setup, confirm, disable, and the second login step. */
import type { FastifyInstance } from 'fastify';
import qrcode from 'qrcode-generator';
import { newId, nowIso } from '@clovolio/db';
import { AppError, badRequest, unauthorized } from '../../lib/errors.ts';
import { verifyPassword } from '../../lib/password.ts';
import { sql } from 'kysely';
import { hashToken, newToken } from '../../lib/tokens.ts';
import {
  decryptSecret,
  encryptSecret,
  hashRecoveryCode,
  newRecoveryCodes,
  newTotpSecret,
  otpauthUri,
  verifyTotp,
} from '../../lib/totp.ts';
import { LoginLimiter } from './limiter.ts';
import * as repo from './repo.ts';

const PENDING_MS = 10 * 60 * 1000;
const TICKET_MS = 5 * 60 * 1000;
const TICKET_TRIES = 5;
/** Per user across tickets: a correct password must not buy unlimited code guesses. */
const USER_TRIES = 10;

const badCode = () => badRequest('invalid_code', 'This code is not right. Try the newest one.');

export function totpService(app: FastifyInstance) {
  const { db, clock, config, audit } = app.clovolio;
  const secretKey = config.sessionSecret;
  const perUser = new LoginLimiter(USER_TRIES);

  async function kvGet<T>(key: string): Promise<T | null> {
    const row = await db.selectFrom('kv').select('value').where('key', '=', key).executeTakeFirst();
    return row ? (JSON.parse(row.value) as T) : null;
  }
  async function kvPut(key: string, value: unknown) {
    const now = nowIso();
    await db
      .insertInto('kv')
      .values({ key, value: JSON.stringify(value), updated_at: now })
      .onConflict((oc) =>
        oc.column('key').doUpdateSet({ value: JSON.stringify(value), updated_at: now }),
      )
      .execute();
  }
  const kvDel = (key: string) => db.deleteFrom('kv').where('key', '=', key).execute();

  /** A code is good once: the same time step cannot be replayed, even by parallel requests. */
  async function useTotp(userId: string, secretEnc: string, code: string) {
    const step = verifyTotp(decryptSecret(secretEnc, secretKey), code, clock.now());
    if (step === null) return false;
    const key = `totp.step.${userId}`;
    const now = nowIso();
    const ins = await db
      .insertInto('kv')
      .values({ key, value: String(step), updated_at: now })
      .onConflict((oc) => oc.column('key').doNothing())
      .executeTakeFirst();
    if (Number(ins.numInsertedOrUpdatedRows ?? 0) > 0) return true; // not money
    // One conditional write: only a later step than the last one used wins.
    const upd = await db
      .updateTable('kv')
      .set({ value: String(step), updated_at: now })
      .where('key', '=', key)
      .where(sql<boolean>`cast(value as integer) < ${step}`)
      .executeTakeFirst();
    return Number(upd.numUpdatedRows) > 0; // not money
  }

  /** Count an attempt on a ticket atomically; false once the budget is used. */
  async function spendTry(ticketHash: string) {
    const r = await db
      .updateTable('kv')
      .set({ value: sql`cast(cast(value as integer) + 1 as text)`, updated_at: nowIso() })
      .where('key', '=', `totp.tries.${ticketHash}`)
      .where(sql<boolean>`cast(value as integer) < ${TICKET_TRIES}`)
      .executeTakeFirst();
    return Number(r.numUpdatedRows) > 0; // not money
  }

  async function useRecoveryCode(userId: string, code: string) {
    const r = await db
      .updateTable('recovery_codes')
      .set({ used_at: nowIso() })
      .where('user_id', '=', userId)
      .where('code_hash', '=', hashRecoveryCode(code, secretKey))
      .where('used_at', 'is', null)
      .executeTakeFirst();
    return Number(r.numUpdatedRows) > 0; // not money
  }

  return {
    async status(userId: string) {
      const u = await repo.findUserById(db, userId);
      const left = await db
        .selectFrom('recovery_codes')
        .select('id')
        .where('user_id', '=', userId)
        .where('used_at', 'is', null)
        .execute();
      return { enabled: !!u?.totp_secret_enc, recoveryCodesLeft: left.length };
    },

    /** Start setup: a new secret waits 10 minutes for its first code. */
    async start(userId: string) {
      const u = await repo.findUserById(db, userId);
      if (!u) throw unauthorized();
      if (u.totp_secret_enc) throw badRequest('totp_already_on', 'Two-step login is already on.');
      const h = await repo.findHousehold(db, u.household_id);
      const secret = newTotpSecret();
      await kvPut(`totp.pending.${userId}`, {
        enc: encryptSecret(secret, secretKey),
        expires: clock.now().getTime() + PENDING_MS,
      });
      const uri = otpauthUri(secret, u.email, h.name);
      const qr = qrcode(0, 'M');
      qr.addData(uri);
      qr.make();
      const svg = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
      return {
        secret,
        uri,
        qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
      };
    },

    /** Confirm with the first code: turns it on and returns 8 recovery codes, shown once. */
    async confirm(userId: string, code: string) {
      const pending = await kvGet<{ enc: string; expires: number }>(`totp.pending.${userId}`);
      if (!pending || pending.expires < clock.now().getTime())
        throw badRequest('totp_setup_expired', 'Start again: the setup expired.');
      if (verifyTotp(decryptSecret(pending.enc, secretKey), code, clock.now()) === null)
        throw badCode();
      const u = await repo.findUserById(db, userId);
      if (!u) throw unauthorized();
      const codes = newRecoveryCodes();
      const now = nowIso();
      await db.transaction().execute(async (trx) => {
        await trx
          .updateTable('users')
          .set({ totp_secret_enc: pending.enc, updated_at: now })
          .where('id', '=', userId)
          .execute();
        await trx.deleteFrom('recovery_codes').where('user_id', '=', userId).execute();
        await trx
          .insertInto('recovery_codes')
          .values(
            codes.map((c) => ({
              id: newId(),
              user_id: userId,
              code_hash: hashRecoveryCode(c, secretKey),
              used_at: null,
              created_at: now,
            })),
          )
          .execute();
        // A 2FA change logs out every other session (rotation).
        await trx.deleteFrom('sessions').where('user_id', '=', userId).execute();
      });
      await kvDel(`totp.pending.${userId}`);
      await audit({ householdId: u.household_id, userId, action: 'totp.enable' });
      return codes;
    },

    async disable(userId: string, password: string) {
      const u = await repo.findUserById(db, userId);
      if (!u) throw unauthorized();
      if (!(await verifyPassword(u.password_hash, password)))
        throw badRequest('wrong_password', 'Your current password is not right.');
      await db.transaction().execute(async (trx) => {
        await trx
          .updateTable('users')
          .set({ totp_secret_enc: null, updated_at: nowIso() })
          .where('id', '=', userId)
          .execute();
        await trx.deleteFrom('recovery_codes').where('user_id', '=', userId).execute();
        await trx.deleteFrom('sessions').where('user_id', '=', userId).execute();
      });
      await kvDel(`totp.step.${userId}`);
      await audit({ householdId: u.household_id, userId, action: 'totp.disable' });
    },

    /** After a correct password: a 5-minute ticket for the second step. */
    async ticket(userId: string, remember: boolean) {
      const t = newToken();
      await kvPut(`totp.ticket.${hashToken(t)}`, {
        userId,
        remember,
        expires: clock.now().getTime() + TICKET_MS,
      });
      await kvPut(`totp.tries.${hashToken(t)}`, 0);
      return t;
    },

    /** Second step: a TOTP code or a recovery code. Returns the user id and "remember". */
    async secondStep(ticket: string, code: string) {
      const h = hashToken(ticket);
      const key = `totp.ticket.${h}`;
      const t = await kvGet<{ userId: string; remember: boolean; expires: number }>(key);
      const forget = () => Promise.all([kvDel(key), kvDel(`totp.tries.${h}`)]);
      if (!t || t.expires < clock.now().getTime()) {
        if (t) await forget();
        throw new AppError(401, 'login_expired', 'Log in again: this step expired.');
      }
      // Every attempt is counted before the code is checked (at most 5 per ticket).
      if (!(await spendTry(h))) {
        await forget();
        throw new AppError(401, 'login_expired', 'Log in again: this step expired.');
      }
      const u = await repo.findUserById(db, t.userId);
      if (!u?.totp_secret_enc)
        throw new AppError(401, 'login_expired', 'Log in again: this step expired.');
      // Counted before the check, like the ticket tries; cleared on success.
      const now = clock.now().getTime();
      if (perUser.blocked(u.id, now))
        throw new AppError(
          429,
          'too_many_attempts',
          'Too many tries. Wait 15 minutes and try again.',
        );
      perUser.fail(u.id, now);
      const ok = /^\s*[\d\s]+$/.test(code)
        ? await useTotp(u.id, u.totp_secret_enc, code)
        : await useRecoveryCode(u.id, code);
      if (!ok) {
        await audit({ householdId: u.household_id, userId: u.id, action: 'login.totp_failed' });
        throw badCode();
      }
      perUser.clear(u.id);
      await forget();
      if (!/^\s*[\d\s]+$/.test(code))
        await audit({ householdId: u.household_id, userId: u.id, action: 'login.recovery_code' });
      return { userId: u.id, remember: t.remember };
    },
  };
}
