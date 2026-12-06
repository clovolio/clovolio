/** Two-step login: setup, confirm, disable, and the second login step (doc 06 §8, §11.2). */
import type { FastifyInstance } from 'fastify';
import qrcode from 'qrcode-generator';
import { newId, nowIso } from '@clovolio/db';
import { AppError, badRequest, unauthorized } from '../../lib/errors.ts';
import { verifyPassword } from '../../lib/password.ts';
import { hashToken, newToken } from '../../lib/tokens.ts';
import {
  decryptSecret,
  encryptSecret,
  newRecoveryCodes,
  newTotpSecret,
  normalizeRecoveryCode,
  otpauthUri,
  verifyTotp,
} from '../../lib/totp.ts';
import * as repo from './repo.ts';

const PENDING_MS = 10 * 60 * 1000;
const TICKET_MS = 5 * 60 * 1000;
const TICKET_TRIES = 5;

const badCode = () => badRequest('invalid_code', 'This code is not right. Try the newest one.');

export function totpService(app: FastifyInstance) {
  const { db, clock, config, audit } = app.clovolio;
  const secretKey = config.sessionSecret;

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

  /** A code is good once: the same time step cannot be replayed. */
  async function useTotp(userId: string, secretEnc: string, code: string) {
    const step = verifyTotp(decryptSecret(secretEnc, secretKey), code, clock.now());
    if (step === null) return false;
    const last = await kvGet<number>(`totp.step.${userId}`);
    if (last !== null && step <= last) return false;
    await kvPut(`totp.step.${userId}`, step);
    return true;
  }

  async function useRecoveryCode(userId: string, code: string) {
    const r = await db
      .updateTable('recovery_codes')
      .set({ used_at: nowIso() })
      .where('user_id', '=', userId)
      .where('code_hash', '=', hashToken(normalizeRecoveryCode(code)))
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
              code_hash: hashToken(c),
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
        tries: 0,
      });
      return t;
    },

    /** Second step: a TOTP code or a recovery code. Returns the user id and "remember". */
    async secondStep(ticket: string, code: string) {
      const key = `totp.ticket.${hashToken(ticket)}`;
      const t = await kvGet<{ userId: string; remember: boolean; expires: number; tries: number }>(
        key,
      );
      if (!t || t.expires < clock.now().getTime() || t.tries >= TICKET_TRIES) {
        if (t) await kvDel(key);
        throw new AppError(401, 'login_expired', 'Log in again: this step expired.');
      }
      const u = await repo.findUserById(db, t.userId);
      if (!u?.totp_secret_enc)
        throw new AppError(401, 'login_expired', 'Log in again: this step expired.');
      const ok = /^\s*[\d\s]+$/.test(code)
        ? await useTotp(u.id, u.totp_secret_enc, code)
        : await useRecoveryCode(u.id, code);
      if (!ok) {
        await kvPut(key, { ...t, tries: t.tries + 1 });
        await audit({ householdId: u.household_id, userId: u.id, action: 'login.totp_failed' });
        throw badCode();
      }
      await kvDel(key);
      if (!/^\s*[\d\s]+$/.test(code))
        await audit({ householdId: u.household_id, userId: u.id, action: 'login.recovery_code' });
      return { userId: u.id, remember: t.remember };
    },
  };
}
