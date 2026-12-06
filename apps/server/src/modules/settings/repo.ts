import type { Kysely, Transaction } from 'kysely';
import type { Database } from '@clovolio/db';
import { nowIso } from '@clovolio/db';

type Db = Kysely<Database> | Transaction<Database>;

export async function displayCurrencies(db: Db, householdId: string): Promise<string[]> {
  const rows = await db
    .selectFrom('display_currencies')
    .select('code')
    .where('household_id', '=', householdId)
    .orderBy('sort')
    .execute();
  return rows.map((r) => r.code);
}

export async function replaceDisplayCurrencies(
  db: Db,
  householdId: string,
  codes: readonly string[],
) {
  const now = nowIso();
  await db.deleteFrom('display_currencies').where('household_id', '=', householdId).execute();
  if (codes.length) {
    await db
      .insertInto('display_currencies')
      .values(
        codes.map((code, sort) => ({
          household_id: householdId,
          code,
          sort,
          created_at: now,
          updated_at: now,
        })),
      )
      .execute();
  }
}
