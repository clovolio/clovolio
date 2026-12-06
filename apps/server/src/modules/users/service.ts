/**
 * Household members and invites: invite links are single use,
 * expire after 24 hours and are stored hashed. Email goes out through SMTP when configured;
 * otherwise the owner gets the link to share.
 */
import type { FastifyInstance } from 'fastify';
import { newId, nowIso } from '@clovolio/db';
import { AppError, badRequest, notFound } from '../../lib/errors.ts';
import { renderEmail } from '../../lib/mail.ts';
import { MIN_PASSWORD_LENGTH, hashPassword } from '../../lib/password.ts';
import { t } from '../../lib/strings.ts';
import { hashToken, newToken } from '../../lib/tokens.ts';
import type { SessionUser } from '../../context.ts';

export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
type Role = 'owner' | 'viewer';

const invalidInvite = () =>
  new AppError(404, 'invalid_invite', 'This invite link is not valid any more.');

export function userService(app: FastifyInstance) {
  const { db, clock, config, audit } = app.clovolio;

  async function ownersLeft(householdId: string, without: string) {
    const rows = await db
      .selectFrom('users')
      .select('id')
      .where('household_id', '=', householdId)
      .where('role', '=', 'owner')
      .where('id', '!=', without)
      .execute();
    return rows.length;
  }

  async function findInvite(token: string) {
    const inv = await db
      .selectFrom('invites')
      .innerJoin('households', 'households.id', 'invites.household_id')
      .select([
        'invites.id',
        'invites.household_id',
        'invites.email',
        'invites.role',
        'invites.expires_at',
        'invites.accepted_at',
        'households.name as server',
      ])
      .where('invites.token_hash', '=', hashToken(token))
      .executeTakeFirst();
    if (!inv || inv.accepted_at || new Date(inv.expires_at) <= clock.now()) throw invalidInvite();
    return inv;
  }

  return {
    async list(householdId: string) {
      const [members, invites] = await Promise.all([
        db
          .selectFrom('users')
          .select(['id', 'name', 'email', 'role', 'last_login_at', 'created_at'])
          .where('household_id', '=', householdId)
          .orderBy('created_at')
          .orderBy('id')
          .execute(),
        db
          .selectFrom('invites')
          .select(['id', 'email', 'role', 'expires_at', 'created_at'])
          .where('household_id', '=', householdId)
          .where('accepted_at', 'is', null)
          .where('expires_at', '>', clock.now().toISOString())
          .orderBy('created_at')
          .orderBy('id')
          .execute(),
      ]);
      return {
        members: members.map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          role: m.role,
          lastLoginAt: m.last_login_at,
        })),
        invites: invites.map((i) => ({
          id: i.id,
          email: i.email,
          role: i.role,
          expiresAt: i.expires_at,
        })),
        emailEnabled: app.clovolio.mailer !== null,
      };
    },

    /** Create an invite (replacing an open one for the same email) and email it when possible. */
    async invite(by: SessionUser, input: { email: string; role: Role }) {
      const email = input.email.trim().toLowerCase();
      const taken = await db
        .selectFrom('users')
        .select('id')
        .where('email', '=', email)
        .executeTakeFirst();
      if (taken) throw badRequest('email_taken', 'Someone with this email is already a member.');
      const token = newToken();
      const now = nowIso();
      const id = newId();
      await db.transaction().execute(async (trx) => {
        await trx
          .deleteFrom('invites')
          .where('household_id', '=', by.householdId)
          .where('email', '=', email)
          .where('accepted_at', 'is', null)
          .execute();
        await trx
          .insertInto('invites')
          .values({
            id,
            household_id: by.householdId,
            email,
            role: input.role,
            token_hash: hashToken(token),
            expires_at: new Date(clock.now().getTime() + INVITE_TTL_MS).toISOString(),
            accepted_at: null,
            created_at: now,
            updated_at: now,
          })
          .execute();
      });
      const link = `${config.rootUrl.replace(/\/$/, '')}/invite/${token}`;
      let emailSent = false;
      const mailer = app.clovolio.mailer;
      if (mailer) {
        const house = await db
          .selectFrom('households')
          .select('name')
          .where('id', '=', by.householdId)
          .executeTakeFirstOrThrow();
        const lang = by.language;
        const vars = { name: by.name, server: house.name };
        const body = renderEmail({
          lang,
          heading: t(lang, 'invite_heading'),
          lines: [t(lang, 'invite_line1', vars), t(lang, 'invite_line2')],
          button: { label: t(lang, 'invite_button'), url: link },
          footer: t(lang, 'footer', vars),
        });
        try {
          await mailer.send({ to: email, subject: t(lang, 'invite_subject', vars), ...body });
          emailSent = true;
        } catch (e) {
          app.log.warn({ err: e }, 'invite email failed; returning the link instead');
        }
      }
      await audit({
        householdId: by.householdId,
        userId: by.id,
        action: 'invite.create',
        meta: { inviteId: id, role: input.role, emailSent },
      });
      // The link is shown only when it was not emailed (it is a secret for one person).
      return { id, emailSent, link: emailSent ? null : link };
    },

    async revokeInvite(by: SessionUser, id: string) {
      const res = await db
        .deleteFrom('invites')
        .where('household_id', '=', by.householdId)
        .where('id', '=', id)
        .where('accepted_at', 'is', null)
        .executeTakeFirst();
      if (!res.numDeletedRows) throw notFound('Invite');
      await audit({
        householdId: by.householdId,
        userId: by.id,
        action: 'invite.revoke',
        meta: { inviteId: id },
      });
    },

    async peek(token: string) {
      const inv = await findInvite(token);
      return { email: inv.email, role: inv.role, serverName: inv.server };
    },

    async accept(token: string, input: { name: string; password: string; language: 'en' | 'id' }) {
      if (input.password.length < MIN_PASSWORD_LENGTH)
        throw badRequest('weak_password', `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      const inv = await findInvite(token);
      const pw = await hashPassword(input.password);
      const now = nowIso();
      const userId = newId();
      await db.transaction().execute(async (trx) => {
        // Single use: only the first accept marks the invite.
        const marked = await trx
          .updateTable('invites')
          .set({ accepted_at: now, updated_at: now })
          .where('id', '=', inv.id)
          .where('accepted_at', 'is', null)
          .executeTakeFirst();
        if (!marked.numUpdatedRows) throw invalidInvite();
        const taken = await trx
          .selectFrom('users')
          .select('id')
          .where('email', '=', inv.email)
          .executeTakeFirst();
        if (taken) throw badRequest('email_taken', 'Someone with this email is already a member.');
        await trx
          .insertInto('users')
          .values({
            id: userId,
            household_id: inv.household_id,
            email: inv.email,
            name: input.name.trim(),
            password_hash: pw.hash,
            password_params: pw.params,
            role: inv.role,
            language: input.language,
            totp_secret_enc: null,
            last_login_at: now,
            created_at: now,
            updated_at: now,
          })
          .execute();
      });
      await audit({
        householdId: inv.household_id,
        userId,
        action: 'invite.accept',
        meta: { inviteId: inv.id },
      });
      return userId;
    },

    async setRole(by: SessionUser, id: string, role: Role) {
      const u = await db
        .selectFrom('users')
        .select(['id', 'role'])
        .where('household_id', '=', by.householdId)
        .where('id', '=', id)
        .executeTakeFirst();
      if (!u) throw notFound('Member');
      if (u.role === role) return;
      if (u.role === 'owner' && (await ownersLeft(by.householdId, id)) === 0)
        throw badRequest('last_owner', 'Keep at least one owner.');
      await db
        .updateTable('users')
        .set({ role, updated_at: nowIso() })
        .where('id', '=', id)
        .execute();
      // A role change takes effect at once: end the member's sessions.
      await db.deleteFrom('sessions').where('user_id', '=', id).execute();
      await audit({
        householdId: by.householdId,
        userId: by.id,
        action: 'user.role',
        meta: { id, role },
      });
    },

    async remove(by: SessionUser, id: string) {
      if (id === by.id) throw badRequest('cannot_remove_self', 'You cannot remove yourself.');
      const u = await db
        .selectFrom('users')
        .select(['id', 'role'])
        .where('household_id', '=', by.householdId)
        .where('id', '=', id)
        .executeTakeFirst();
      if (!u) throw notFound('Member');
      await db.transaction().execute(async (trx) => {
        await trx.deleteFrom('sessions').where('user_id', '=', id).execute();
        await trx.deleteFrom('push_subscriptions').where('user_id', '=', id).execute();
        await trx.deleteFrom('recovery_codes').where('user_id', '=', id).execute();
        await trx.deleteFrom('users').where('id', '=', id).execute();
      });
      await audit({
        householdId: by.householdId,
        userId: by.id,
        action: 'user.remove',
        meta: { id },
      });
    },
  };
}
