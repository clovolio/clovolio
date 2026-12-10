import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as core from '@clovolio/core';
import { type Api, type TestApp, makeApp, setupOwner } from './helpers.ts';

vi.mock('@clovolio/core', async (orig) => {
  const m = await orig<typeof core>();
  return { ...m, snapshotTotals: vi.fn(m.snapshotTotals) };
});

const totals = vi.mocked(core.snapshotTotals);

let t: TestApp;
let api: Api;
let householdId: string;
let cash: string;

const liquid = async () =>
  ((await api('GET', '/timeline')).json().bars as { month: string; liquid: string }[]).map((b) => [
    b.month,
    b.liquid,
  ]);

beforeEach(async () => {
  t = await makeApp();
  ({ api, householdId } = await setupOwner(t.app));
  const bank = (await api('POST', '/platforms', { name: 'Bank', kind: 'bank' })).json().id;
  cash = (await api('POST', `/platforms/${bank}/holdings`, { name: 'Savings', unit: 'IDR' })).json()
    .id;
  for (const [m, v] of [
    ['2026-10', '50000000'],
    ['2026-11', '30000000'],
  ] as const) {
    await api('PUT', `/checkins/${m}/draft`, { values: { [cash]: v }, rates: {} });
    expect((await api('POST', `/checkins/${m}/save`, { version: 1 })).statusCode).toBe(200);
  }
  totals.mockClear();
});
afterEach(async () => t.close());

describe('timeline month totals cache', () => {
  it('does not recompute saved months on a second request with no writes', async () => {
    const first = (await api('GET', '/timeline')).body;
    expect(totals).toHaveBeenCalledTimes(2);
    totals.mockClear();
    expect((await api('GET', '/timeline')).body).toBe(first);
    expect(totals).not.toHaveBeenCalled();
  });

  it('shows an edited saved month in the next response', async () => {
    await liquid();
    const c = (await api('GET', '/checkins/2026-11')).json();
    expect((await api('POST', '/checkins/2026-11/reopen', { version: c.version })).statusCode).toBe(
      200,
    );
    const d = (await api('GET', '/checkins/2026-11')).json();
    await api('PUT', '/checkins/2026-11/draft', {
      values: { [cash]: '31000000' },
      rates: {},
      version: d.version,
    });
    const s = await api('POST', '/checkins/2026-11/save', { version: d.version + 1 });
    expect(s.statusCode, s.body).toBe(200);
    expect(await liquid()).toEqual([
      ['2026-10', '50000000'],
      ['2026-11', '31000000'],
    ]);
  });

  it('shows a restored backup, even when it differs at the same version', async () => {
    const backup = (await api('POST', '/backup/export', { encrypt: false })).json().content;
    // Same id and version, different amount: only a restore can put the old figure back.
    await t.db.db
      .updateTable('checkin_values')
      .set({ amount: '1' })
      .where('household_id', '=', householdId)
      .execute();
    expect((await liquid()).map((r) => r[1])).toEqual(['1', '1']);
    const r = await api('POST', '/backup/restore', { content: backup, mode: 'replace' });
    expect(r.statusCode, r.body).toBe(200);
    expect(await liquid()).toEqual([
      ['2026-10', '50000000'],
      ['2026-11', '30000000'],
    ]);
  });

  it('shows months committed by an import', async () => {
    await liquid();
    const text = 'Month,Platform,Holding,Amount,Unit\nSep 2026,Bank,Savings,7000000,IDR\n';
    const rows = (await api('POST', '/import/parse', { kind: 'text', text })).json().sheets[0].rows;
    const mapping = {
      layout: 'long',
      headerRow: 0,
      locale: 'en',
      columns: { month: 0, platform: 1, holding: 2, amount: 3, unit: 4 },
      defaults: {},
    };
    const r = await api('POST', '/import/commit', { rows, mapping });
    expect(r.statusCode, r.body).toBe(200);
    expect((await liquid()).map((x) => x[0])).toEqual(['2026-09', '2026-10', '2026-11']);
  });

  it('shows the new base currency', async () => {
    const before = (await api('GET', '/timeline')).json();
    expect(before.baseCurrency).toBe('IDR');
    const hh = (await api('GET', '/settings')).json();
    const r = await api('PATCH', '/settings', { version: hh.version, baseCurrency: 'USD' });
    expect(r.statusCode, r.body).toBe(200);
    const after = (await api('GET', '/timeline')).json();
    expect(after.baseCurrency).toBe('USD');
    expect(after.bars[0].liquid).not.toBe(before.bars[0].liquid);
  });
});
