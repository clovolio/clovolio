import type { Insertable, Kysely, Transaction } from 'kysely';
import type { Database } from '@clovolio/db';

type Db = Kysely<Database> | Transaction<Database>;

export async function listGoals(db: Db, householdId: string) {
  const goals = await db
    .selectFrom('goals')
    .selectAll()
    .where('household_id', '=', householdId)
    .where('archived_at', 'is', null)
    .orderBy('sort')
    .orderBy('created_at')
    .orderBy('id')
    .execute();
  const classes = await db
    .selectFrom('goal_classes')
    .select(['goal_id', 'asset_class'])
    .where('household_id', '=', householdId)
    .execute();
  return goals.map((g) => ({
    ...g,
    classes: classes.filter((c) => c.goal_id === g.id).map((c) => c.asset_class),
  }));
}

export const findGoal = (db: Db, householdId: string, id: string) =>
  db
    .selectFrom('goals')
    .selectAll()
    .where('household_id', '=', householdId)
    .where('id', '=', id)
    .where('archived_at', 'is', null)
    .executeTakeFirst();

export const insertGoal = (db: Db, row: Insertable<Database['goals']>) =>
  db.insertInto('goals').values(row).execute();

export async function replaceClasses(
  db: Db,
  householdId: string,
  goalId: string,
  classes: readonly string[],
  now: string,
) {
  await db.deleteFrom('goal_classes').where('goal_id', '=', goalId).execute();
  if (classes.length) {
    await db
      .insertInto('goal_classes')
      .values(
        classes.map((asset_class) => ({
          goal_id: goalId,
          asset_class,
          household_id: householdId,
          created_at: now,
          updated_at: now,
        })),
      )
      .execute();
  }
}

export async function nextGoalSort(db: Db, householdId: string): Promise<number> {
  const rows = await db
    .selectFrom('goals')
    .select('sort')
    .where('household_id', '=', householdId)
    .execute();
  return rows.reduce((m, r) => Math.max(m, r.sort), -1) + 1;
}

export async function updateGoal(
  db: Db,
  householdId: string,
  id: string,
  version: number,
  patch: Partial<
    Pick<
      Database['goals'],
      'name' | 'kind' | 'measure' | 'currency' | 'amount' | 'target_month' | 'archived_at'
    >
  > & { updated_at: string },
): Promise<boolean> {
  const r = await db
    .updateTable('goals')
    .set({ ...patch, version: version + 1 })
    .where('household_id', '=', householdId)
    .where('id', '=', id)
    .where('version', '=', version)
    .executeTakeFirst();
  return Number(r.numUpdatedRows) === 1;
}

/** Open (unresolved) realign plans, latest per goal. */
export async function openPlans(db: Db, householdId: string) {
  const rows = await db
    .selectFrom('goal_plans')
    .select(['goal_id', 'month', 'option', 'months', 'text'])
    .where('household_id', '=', householdId)
    .where('resolved_at', 'is', null)
    .orderBy('month', 'desc')
    .execute();
  const out = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!out.has(r.goal_id)) out.set(r.goal_id, r);
  return out;
}
