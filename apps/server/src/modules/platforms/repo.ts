import type { Insertable, Kysely, Transaction } from 'kysely';
import type { Database } from '@clovolio/db';

type Db = Kysely<Database> | Transaction<Database>;

export const listPlatforms = (db: Db, householdId: string) =>
  db
    .selectFrom('platforms')
    .selectAll()
    .where('household_id', '=', householdId)
    .orderBy('sort')
    .orderBy('created_at')
    .orderBy('id')
    .execute();

export const listHoldings = (db: Db, householdId: string) =>
  db
    .selectFrom('holdings')
    .selectAll()
    .where('household_id', '=', householdId)
    .orderBy('created_at')
    .orderBy('id')
    .execute();

export const findPlatform = (db: Db, householdId: string, id: string) =>
  db
    .selectFrom('platforms')
    .selectAll()
    .where('household_id', '=', householdId)
    .where('id', '=', id)
    .executeTakeFirst();

export const findHolding = (db: Db, householdId: string, id: string) =>
  db
    .selectFrom('holdings')
    .selectAll()
    .where('household_id', '=', householdId)
    .where('id', '=', id)
    .executeTakeFirst();

export async function nextPlatformSort(db: Db, householdId: string): Promise<number> {
  const rows = await db
    .selectFrom('platforms')
    .select('sort')
    .where('household_id', '=', householdId)
    .execute();
  return rows.reduce((m, r) => Math.max(m, r.sort), -1) + 1;
}

export const insertPlatform = (db: Db, row: Insertable<Database['platforms']>) =>
  db.insertInto('platforms').values(row).execute();

export const insertHolding = (db: Db, row: Insertable<Database['holdings']>) =>
  db.insertInto('holdings').values(row).execute();

/** Optimistic update: only when `version` matches. Returns false when nothing was updated. */
export async function updatePlatform(
  db: Db,
  householdId: string,
  id: string,
  version: number,
  patch: Partial<Pick<Database['platforms'], 'name' | 'kind' | 'status'>> & { updated_at: string },
): Promise<boolean> {
  const r = await db
    .updateTable('platforms')
    .set({ ...patch, version: version + 1 })
    .where('household_id', '=', householdId)
    .where('id', '=', id)
    .where('version', '=', version)
    .executeTakeFirst();
  return Number(r.numUpdatedRows) === 1;
}

export async function updateHolding(
  db: Db,
  householdId: string,
  id: string,
  version: number,
  patch: Partial<Pick<Database['holdings'], 'name' | 'asset_class' | 'status' | 'tag'>> & {
    updated_at: string;
  },
): Promise<boolean> {
  const r = await db
    .updateTable('holdings')
    .set({ ...patch, version: version + 1 })
    .where('household_id', '=', householdId)
    .where('id', '=', id)
    .where('version', '=', version)
    .executeTakeFirst();
  return Number(r.numUpdatedRows) === 1;
}
