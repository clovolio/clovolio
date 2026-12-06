import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Kysely } from 'kysely';
import { describe, expect, it } from 'vitest';
import { migrateCoreTo, migrateToLatest, migrationStatus, newId } from '../src/index.ts';
import checksums from '../src/migrations/checksums.json' with { type: 'json' };
import { coreMigrations } from '../src/migrations/index.ts';
import { RELEASED_SCHEMAS } from '../src/migrations/released.ts';
import { createTestDb } from '../src/testing.ts';

const DIR = join(import.meta.dirname, '../src/migrations');

describe('released migrations', () => {
  it('are never edited after release (checksums)', () => {
    const released = new Set(Object.values(RELEASED_SCHEMAS));
    for (const [file, sum] of Object.entries(checksums as Record<string, string>)) {
      const text = readFileSync(join(DIR, file), 'utf8').replace(/\r\n/g, '\n');
      expect(createHash('sha256').update(text).digest('hex'), file).toBe(sum);
    }
    // Every released migration has a checksum.
    for (const name of released) expect(Object.keys(checksums)).toContain(`${name}.ts`);
    // Every migration file is registered.
    const files = readdirSync(DIR).filter((f) => /^\d{4}_.*\.ts$/.test(f));
    expect(files.map((f) => f.replace(/\.ts$/, ''))).toEqual(Object.keys(coreMigrations));
  });
});

/** Data a household has after using a released version (columns as in 0001_initial). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function seed(db: Kysely<any>) {
  const now = '2026-11-30T10:00:00.000Z';
  const d = { created_at: now, updated_at: now };
  const hh = newId();
  const user = newId();
  const platform = newId();
  const holding = newId();
  const checkin = newId();
  const goal = newId();
  await db
    .insertInto('households')
    .values({ id: hh, name: 'Home', base_currency: 'IDR', ...d })
    .execute();
  await db
    .insertInto('users')
    .values({
      id: user,
      household_id: hh,
      email: 'a@example.com',
      name: 'A',
      password_hash: 'x',
      password_params: 'p',
      role: 'owner',
      language: 'id',
      totp_secret_enc: null,
      last_login_at: null,
      ...d,
    })
    .execute();
  await db
    .insertInto('platforms')
    .values({
      id: platform,
      household_id: hh,
      name: 'Bank',
      kind: 'bank',
      source: 'manual',
      status: 'open',
      sort: 0,
      ...d,
    })
    .execute();
  await db
    .insertInto('holdings')
    .values({
      id: holding,
      household_id: hh,
      platform_id: platform,
      name: 'Savings',
      unit: 'IDR',
      asset_class: 'cash',
      tag: null,
      status: 'open',
      created_month: '2026-11',
      ...d,
    })
    .execute();
  await db
    .insertInto('checkins')
    .values({
      id: checkin,
      household_id: hh,
      month: '2026-11',
      note: 'n',
      status: 'saved',
      origin: 'live',
      saved_at: now,
      ...d,
    })
    .execute();
  await db
    .insertInto('checkin_values')
    .values({
      checkin_id: checkin,
      holding_id: holding,
      household_id: hh,
      amount: '12345678.9',
      ...d,
    })
    .execute();
  await db
    .insertInto('checkin_rates')
    .values({
      checkin_id: checkin,
      unit: 'IDR',
      household_id: hh,
      usd_per_unit: '0.0000625',
      source: 'manual',
      ...d,
    })
    .execute();
  await db
    .insertInto('goals')
    .values({
      id: goal,
      household_id: hh,
      name: 'Floor',
      kind: 'floor',
      measure: 'classes',
      currency: 'IDR',
      amount: '10000000',
      target_month: null,
      sort: 0,
      archived_at: null,
      ...d,
    })
    .execute();
  return { hh, holding };
}

// No released versions yet (first release is 1.0.0): the suite below is skipped until there is one.
describe
  .skipIf(Object.keys(RELEASED_SCHEMAS).length === 0)
  .each(
    Object.entries(RELEASED_SCHEMAS).length ? Object.entries(RELEASED_SCHEMAS) : [['none', '']],
  )('upgrade from %s', (version, last) => {
  it(`keeps every record when migrating from ${version} to the latest schema`, async () => {
    const t = await createTestDb([], { migrate: false });
    try {
      await migrateCoreTo(t.db, last);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { hh } = await seed(t.db as unknown as Kysely<any>);
      await migrateToLatest(t.db);
      expect((await migrationStatus(t.db)).pending).toEqual([]);
      const v = await t.db.selectFrom('checkin_values').selectAll().executeTakeFirstOrThrow();
      expect(v.amount).toBe('12345678.9');
      const u = await t.db
        .selectFrom('users')
        .select(['language', 'role'])
        .executeTakeFirstOrThrow();
      expect(u).toEqual({ language: 'id', role: 'owner' });
      // Tables added after the release are usable.
      await t.db
        .insertInto('ai_summaries')
        .values({
          household_id: hh,
          month: '2026-11',
          language: 'en',
          text: 'ok',
          created_at: 'x',
          updated_at: 'x',
        })
        .execute();
    } finally {
      await t.close();
    }
  });
});
