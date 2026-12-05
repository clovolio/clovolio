import type { Kysely } from 'kysely';
import type { Database } from '@clovolio/db';

export const findUserByEmail = (db: Kysely<Database>, email: string) =>
  db
    .selectFrom('users')
    .selectAll()
    .where('email', '=', email.trim().toLowerCase())
    .executeTakeFirst();

export const findUserById = (db: Kysely<Database>, id: string) =>
  db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst();

export const findHousehold = (db: Kysely<Database>, id: string) =>
  db.selectFrom('households').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

export async function updatePassword(
  db: Kysely<Database>,
  userId: string,
  hash: string,
  params: string,
  now: string,
) {
  await db
    .updateTable('users')
    .set({ password_hash: hash, password_params: params, updated_at: now })
    .where('id', '=', userId)
    .execute();
}

export async function touchLogin(db: Kysely<Database>, userId: string, now: string) {
  await db.updateTable('users').set({ last_login_at: now }).where('id', '=', userId).execute();
}

export async function deleteSession(db: Kysely<Database>, id: string) {
  await db.deleteFrom('sessions').where('id', '=', id).execute();
}

export async function deleteUserSessions(db: Kysely<Database>, userId: string) {
  await db.deleteFrom('sessions').where('user_id', '=', userId).execute();
}
