import type { Kysely, Selectable } from 'kysely';
import type { Database } from '@clovolio/db';

export type Db = Kysely<Database>;

export interface Snapshot {
  id: string;
  month: string;
  status: 'draft' | 'saved';
  origin: 'live' | 'backfilled' | 'imported';
  note: string | null;
  version: number;
  savedAt: string | null;
  values: Record<string, string>;
  rates: Record<string, string>;
  rateSources: Record<string, string>;
}

export const findCheckin = (db: Db, householdId: string, month: string) =>
  db
    .selectFrom('checkins')
    .selectAll()
    .where('household_id', '=', householdId)
    .where('month', '=', month)
    .executeTakeFirst();

type CheckinRow = Selectable<Database['checkins']>;

function toSnapshot(
  row: CheckinRow,
  values: { holding_id: string; amount: string }[],
  rates: { unit: string; usd_per_unit: string; source: string }[],
): Snapshot {
  return {
    id: row.id,
    month: row.month,
    status: row.status,
    origin: row.origin,
    note: row.note,
    version: row.version,
    savedAt: row.saved_at,
    values: Object.fromEntries(values.map((v) => [v.holding_id, v.amount])),
    rates: Object.fromEntries(rates.map((r) => [r.unit, r.usd_per_unit])),
    rateSources: Object.fromEntries(rates.map((r) => [r.unit, r.source])),
  };
}

/**
 * Every saved check-in with its values and rates, oldest first, in three queries whatever the
 * number of months (the timeline needs all of them; one query per month grew with history).
 */
export async function savedSnapshots(db: Db, householdId: string): Promise<Snapshot[]> {
  const saved = (q: ReturnType<typeof db.selectFrom<'checkins'>>) =>
    q.where('household_id', '=', householdId).where('status', '=', 'saved');
  const [rows, values, rates] = await Promise.all([
    saved(db.selectFrom('checkins')).selectAll().orderBy('month').execute(),
    db
      .selectFrom('checkin_values')
      .select(['checkin_id', 'holding_id', 'amount'])
      .where('household_id', '=', householdId)
      .where('checkin_id', 'in', saved(db.selectFrom('checkins')).select('id'))
      .execute(),
    db
      .selectFrom('checkin_rates')
      .select(['checkin_id', 'unit', 'usd_per_unit', 'source'])
      .where('household_id', '=', householdId)
      .where('checkin_id', 'in', saved(db.selectFrom('checkins')).select('id'))
      .execute(),
  ]);
  const group = <T extends { checkin_id: string }>(list: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of list) m.set(x.checkin_id, [...(m.get(x.checkin_id) ?? []), x]);
    return m;
  };
  const v = group(values);
  const r = group(rates);
  return rows.map((row) => toSnapshot(row, v.get(row.id) ?? [], r.get(row.id) ?? []));
}

async function load(db: Db, row: CheckinRow | undefined): Promise<Snapshot | null> {
  if (!row) return null;
  const [values, rates] = await Promise.all([
    db
      .selectFrom('checkin_values')
      .select(['holding_id', 'amount'])
      .where('checkin_id', '=', row.id)
      .execute(),
    db
      .selectFrom('checkin_rates')
      .select(['unit', 'usd_per_unit', 'source'])
      .where('checkin_id', '=', row.id)
      .execute(),
  ]);
  return toSnapshot(row, values, rates);
}

export async function getSnapshot(
  db: Db,
  householdId: string,
  month: string,
): Promise<Snapshot | null> {
  return load(db, await findCheckin(db, householdId, month));
}

/** kv key of the saved copy kept while a saved month is reopened for editing. */
export const editKey = (householdId: string, month: string) =>
  `checkin.edit.${householdId}.${month}`;

/** Months reopened for editing (their saved copy is kept until they are saved or cancelled). */
export async function monthsBeingEdited(db: Db, householdId: string): Promise<string[]> {
  const prefix = editKey(householdId, '');
  const rows = await db.selectFrom('kv').select('key').where('key', 'like', `${prefix}%`).execute();
  return rows.map((r) => r.key.slice(prefix.length)).sort();
}

/** The latest saved check-ins, newest first (default: the latest two, for change vs last month). */
export async function latestSaved(db: Db, householdId: string, count = 2): Promise<Snapshot[]> {
  const rows = await db
    .selectFrom('checkins')
    .selectAll()
    .where('household_id', '=', householdId)
    .where('status', '=', 'saved')
    .orderBy('month', 'desc')
    .limit(count)
    .execute();
  const out: Snapshot[] = [];
  for (const r of rows) out.push((await load(db, r))!);
  return out;
}

export async function listCheckins(
  db: Db,
  householdId: string,
  opts: { cursor?: string | undefined; limit: number },
) {
  let q = db.selectFrom('checkins').selectAll().where('household_id', '=', householdId);
  if (opts.cursor) q = q.where('month', '<', opts.cursor);
  const rows = await q
    .orderBy('month', 'desc')
    .limit(opts.limit + 1)
    .execute();
  const page = rows.slice(0, opts.limit);
  const snaps: Snapshot[] = [];
  for (const r of page) snaps.push((await load(db, r))!);
  return {
    items: snaps,
    nextCursor: rows.length > opts.limit ? page[page.length - 1]!.month : null,
  };
}

export async function cachedRates(db: Db): Promise<Record<string, string>> {
  const rows = await db.selectFrom('price_cache').select(['unit', 'usd_per_unit']).execute();
  return Object.fromEntries(rows.map((r) => [r.unit, r.usd_per_unit]));
}

/** The latest saved check-in before `month`. */
export async function previousSaved(
  db: Db,
  householdId: string,
  month: string,
): Promise<Snapshot | null> {
  const row = await db
    .selectFrom('checkins')
    .selectAll()
    .where('household_id', '=', householdId)
    .where('status', '=', 'saved')
    .where('month', '<', month)
    .orderBy('month', 'desc')
    .limit(1)
    .executeTakeFirst();
  return row ? getSnapshot(db, householdId, row.month) : null;
}

export async function savedMonths(db: Db, householdId: string): Promise<string[]> {
  const rows = await db
    .selectFrom('checkins')
    .select('month')
    .where('household_id', '=', householdId)
    .where('status', '=', 'saved')
    .execute();
  return rows.map((r) => r.month);
}

export async function movesOf(db: Db, checkinId: string) {
  return db
    .selectFrom('checkin_moves')
    .select(['holding_id', 'source', 'amount'])
    .where('checkin_id', '=', checkinId)
    .execute();
}
