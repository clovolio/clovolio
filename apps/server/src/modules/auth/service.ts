import type { FastifyInstance } from 'fastify';
import { nowIso } from '@clovolio/db';
import { AppError, badRequest, unauthorized } from '../../lib/errors.ts';
import {
  MIN_PASSWORD_LENGTH,
  dummyHash,
  hashPassword,
  needsRehash,
  verifyPassword,
} from '../../lib/password.ts';
import { LoginLimiter } from './limiter.ts';
import * as repo from './repo.ts';

export const INVALID_LOGIN = 'Email or password is not right.';

/**
 * Limits: `limiter` is per address + email (5 failures in 15 minutes). `perEmail` is per account
 * across all addresses (20 failures pause logins for that email), except from a browser where
 * this user logged in before (known device), so strangers cannot lock the owner out.
 */
export function authService(
  app: FastifyInstance,
  limiter = new LoginLimiter(),
  perEmail = new LoginLimiter(20),
) {
  const { db, clock, audit } = app.clovolio;

  return {
    /** Same error for unknown email and wrong password; failed tries are rate limited. */
    async login(email: string, password: string, ip: string, deviceUserId: string | null = null) {
      const mail = email.trim().toLowerCase();
      const key = `${ip}|${mail}`;
      const now = clock.now().getTime();
      const tooMany = () =>
        new AppError(429, 'too_many_attempts', 'Too many tries. Wait 15 minutes and try again.');
      if (limiter.blocked(key, now)) throw tooMany();
      const user = await repo.findUserByEmail(db, email);
      const knownDevice = !!user && deviceUserId === user.id;
      if (!knownDevice && perEmail.blocked(mail, now)) throw tooMany();
      const ok = user
        ? await verifyPassword(user.password_hash, password)
        : (await verifyPassword(await dummyHash(), password), false);
      if (!user || !ok) {
        limiter.fail(key, now);
        perEmail.fail(mail, now);
        await audit({
          householdId: user?.household_id ?? null,
          userId: user?.id ?? null,
          action: 'login.failed',
          meta: { ip },
        });
        throw new AppError(401, 'invalid_credentials', INVALID_LOGIN);
      }
      limiter.clear(key);
      perEmail.clear(mail);
      if (needsRehash(user.password_params)) {
        const h = await hashPassword(password);
        await repo.updatePassword(db, user.id, h.hash, h.params, nowIso());
      }
      return user;
    },

    /** The user is in (password, and the second step when two-step login is on). */
    async completeLogin(user: { id: string; household_id: string }, ip: string) {
      await repo.touchLogin(db, user.id, nowIso());
      await audit({
        householdId: user.household_id,
        userId: user.id,
        action: 'login',
        meta: { ip },
      });
    },

    /** Change own password; every other session of the user is dropped (rotation). */
    async changePassword(userId: string, current: string, next: string) {
      const user = await repo.findUserById(db, userId);
      if (!user) throw unauthorized();
      if (!(await verifyPassword(user.password_hash, current))) {
        throw badRequest('wrong_password', 'Your current password is not right.');
      }
      if (next.length < MIN_PASSWORD_LENGTH) {
        throw badRequest('weak_password', `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      }
      const h = await hashPassword(next);
      await repo.updatePassword(db, userId, h.hash, h.params, nowIso());
      await repo.deleteUserSessions(db, userId);
      await audit({ householdId: user.household_id, userId, action: 'password.change' });
      return user;
    },
  };
}
