import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { describe, expect, it } from 'vitest';
import { connect, migrateToLatest } from '@clovolio/db';
import { isMajorUpgrade, recordVersion, snapshotBeforeMigrate } from '../src/lib/upgrade.ts';
import { client, makeApp, setupOwner } from './helpers.ts';

describe('upgrades', () => {
  it('knows a major upgrade', () => {
    expect(isMajorUpgrade('0.4.0', '0.5.0')).toBe(true);
    expect(isMajorUpgrade('0.5.0', '0.5.3')).toBe(false);
    expect(isMajorUpgrade('1.4.0', '1.9.0')).toBe(false);
    expect(isMajorUpgrade('1.9.0', '2.0.0')).toBe(true);
    expect(isMajorUpgrade('0.9.0', '1.0.0')).toBe(true);
    expect(isMajorUpgrade('2.0.0', '1.9.0')).toBe(false);
  });

  it('copies an existing SQLite database before pending migrations, keeping the last 3', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'clovolio-up-'));
    const url = `file:${join(dir, 'clovolio.db')}`;
    const logs: string[] = [];
    // Fresh database: nothing to copy.
    let db = connect(url);
    expect(await snapshotBeforeMigrate(db, url, '0.9.0', (m) => logs.push(m))).toBeNull();
    await migrateToLatest(db.db);
    // Pretend the newest migration has not run yet (an older install).
    await sql`delete from kysely_migration where name = '0004_life_event_facts'`.execute(db.db);
    for (const col of ['amount', 'currency', 'category'])
      await sql
        .raw(`alter table life_events add column ${col} text not null default ''`)
        .execute(db.db);
    for (let i = 0; i < 4; i++) {
      const file = await snapshotBeforeMigrate(db, url, '0.9.0', (m) => logs.push(m));
      expect(file && existsSync(file)).toBe(true);
    }
    expect(readdirSync(join(dir, 'backups'))).toHaveLength(3);
    await migrateToLatest(db.db);
    expect(await snapshotBeforeMigrate(db, url, '0.9.0', () => {})).toBeNull();
    await db.close();
    db = connect(url);
    await db.close();
  });

  it('owners see an upgrade notice once, and can dismiss it', async () => {
    const t = await makeApp();
    try {
      const { api } = await setupOwner(t.app);
      expect((await api('GET', '/server/upgrade-notice')).json()).toEqual({ notice: null });
      await recordVersion(t.db, '0.4.0', null);
      await recordVersion(t.db, '0.5.0', '/data/backups/x.db');
      expect((await api('GET', '/server/upgrade-notice')).json()).toEqual({
        notice: { from: '0.4.0', to: '0.5.0', snapshot: '/data/backups/x.db' },
      });
      expect((await client(t.app)('GET', '/server/upgrade-notice')).statusCode).toBe(401);
      await api('DELETE', '/server/upgrade-notice');
      expect((await api('GET', '/server/upgrade-notice')).json()).toEqual({ notice: null });
    } finally {
      await t.close();
    }
  });
});
