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

/** A JSON value from household_settings, merged over defaults. */
export async function getSetting<T extends object>(
  db: Db,
  householdId: string,
  key: string,
  defaults: T,
): Promise<T> {
  const row = await db
    .selectFrom('household_settings')
    .select('value')
    .where('household_id', '=', householdId)
    .where('key', '=', key)
    .executeTakeFirst();
  if (!row) return defaults;
  try {
    return { ...defaults, ...(JSON.parse(row.value) as Partial<T>) };
  } catch {
    return defaults;
  }
}

export async function putSetting(db: Db, householdId: string, key: string, value: unknown) {
  const now = nowIso();
  await db
    .insertInto('household_settings')
    .values({
      household_id: householdId,
      key,
      value: JSON.stringify(value),
      created_at: now,
      updated_at: now,
    })
    .onConflict((oc) =>
      oc.columns(['household_id', 'key']).doUpdateSet((eb) => ({
        value: eb.ref('excluded.value'),
        updated_at: now,
        version: eb(eb.ref('household_settings.version'), '+', 1),
      })),
    )
    .execute();
}

/** What viewers see (doc 01 §7.2); hidden data is removed by the server. */
export interface ViewerSettings {
  /** Amounts and totals; when off, viewers get percentages and statuses only. */
  amounts: boolean;
  /** Mistake notes and lessons. */
  notes: boolean;
  /** Email/push viewers when a floor breaks. */
  alerts: boolean;
}
export const VIEWER_DEFAULTS: ViewerSettings = { amounts: true, notes: false, alerts: true };
export const viewerSettings = (db: Db, householdId: string) =>
  getSetting(db, householdId, 'viewers', VIEWER_DEFAULTS);
