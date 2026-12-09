/* eslint-disable @typescript-eslint/no-explicit-any */
// Life events are what happened and when: a name and a month. The amount, its currency and the
// category go; what you own (a house, a car) is an illiquid asset instead.
import type { Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  for (const column of ['amount', 'currency', 'category'])
    await db.schema.alterTable('life_events').dropColumn(column).execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('life_events')
    .addColumn('category', 'text', (c) => c.notNull().defaultTo('other'))
    .execute();
  await db.schema
    .alterTable('life_events')
    .addColumn('amount', 'text', (c) => c.notNull().defaultTo('0'))
    .execute();
  await db.schema
    .alterTable('life_events')
    .addColumn('currency', 'text', (c) => c.notNull().defaultTo('IDR'))
    .execute();
}
