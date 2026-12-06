import type { Kysely, Transaction } from 'kysely';
import type { Database } from '@clovolio/db';
import { newId, nowIso } from '@clovolio/db';

type Db = Kysely<Database> | Transaction<Database>;

export async function insertNote(
  db: Db,
  householdId: string,
  n: { goalId: string | null; month: string; kind: 'lesson' | 'note'; text: string },
): Promise<string> {
  const now = nowIso();
  const id = newId();
  await db
    .insertInto('notes')
    .values({
      id,
      household_id: householdId,
      goal_id: n.goalId,
      month: n.month,
      kind: n.kind,
      text: n.text,
      created_at: now,
      updated_at: now,
    })
    .execute();
  return id;
}

/** Latest lesson per goal. */
export async function latestLessons(
  db: Db,
  householdId: string,
): Promise<Map<string, { month: string; text: string }>> {
  const rows = await db
    .selectFrom('notes')
    .select(['goal_id', 'month', 'text', 'created_at'])
    .where('household_id', '=', householdId)
    .where('kind', '=', 'lesson')
    .where('goal_id', 'is not', null)
    .orderBy('month', 'desc')
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc')
    .execute();
  const out = new Map<string, { month: string; text: string }>();
  for (const r of rows)
    if (!out.has(r.goal_id!)) out.set(r.goal_id!, { month: r.month, text: r.text });
  return out;
}

export async function listNotes(
  db: Db,
  householdId: string,
  opts: { cursor?: string | undefined; limit: number },
) {
  let q = db
    .selectFrom('notes')
    .leftJoin('goals', 'goals.id', 'notes.goal_id')
    .select([
      'notes.id',
      'notes.goal_id',
      'goals.name as goal_name',
      'notes.month',
      'notes.kind',
      'notes.text',
      'notes.created_at',
    ])
    .where('notes.household_id', '=', householdId);
  // Cursor: "<month>|<id>", newest first.
  if (opts.cursor) {
    const [m, id] = opts.cursor.split('|') as [string, string];
    q = q.where((eb) =>
      eb.or([
        eb('notes.month', '<', m),
        eb.and([eb('notes.month', '=', m), eb('notes.id', '<', id)]),
      ]),
    );
  }
  const rows = await q
    .orderBy('notes.month', 'desc')
    .orderBy('notes.id', 'desc')
    .limit(opts.limit + 1)
    .execute();
  const page = rows.slice(0, opts.limit);
  const last = page.at(-1);
  return {
    items: page,
    nextCursor: rows.length > opts.limit && last ? `${last.month}|${last.id}` : null,
  };
}
