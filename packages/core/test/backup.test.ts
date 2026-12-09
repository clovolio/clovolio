import { describe, expect, it } from 'vitest';
import {
  type BackupData,
  BACKUP_TABLES,
  emptyBackupData,
  planMerge,
  validateBackup,
} from '../src/backup.ts';

const t = (d: string) => `2026-${d}T00:00:00.000Z`;
function sample(): BackupData {
  const d = emptyBackupData();
  d.platforms.push({
    id: 'p1',
    name: 'BCA',
    kind: 'bank',
    source: 'manual',
    status: 'open',
    sort: 0,
    created_at: t('01-01'),
    updated_at: t('01-01'),
    version: 1,
  });
  d.holdings.push({
    id: 'h1',
    platform_id: 'p1',
    name: 'Tahapan',
    asset_class: 'cash',
    unit: 'IDR',
    tag: null,
    status: 'open',
    created_month: '2026-01',
    created_at: t('01-01'),
    updated_at: t('01-01'),
    version: 1,
  });
  d.checkins.push({
    id: 'c1',
    month: '2026-11',
    note: null,
    status: 'saved',
    origin: 'live',
    saved_at: t('11-30'),
    created_at: t('11-30'),
    updated_at: t('11-30'),
    version: 2,
  });
  d.checkin_values.push({
    checkin_id: 'c1',
    holding_id: 'h1',
    amount: '26000000',
    created_at: t('11-30'),
    updated_at: t('11-30'),
    version: 1,
  });
  d.checkin_rates.push({
    checkin_id: 'c1',
    unit: 'IDR',
    usd_per_unit: '0.0000606',
    source: 'manual',
    created_at: t('11-30'),
    updated_at: t('11-30'),
    version: 1,
  });
  d.goals.push({
    id: 'g1',
    name: 'Cash floor',
    kind: 'floor',
    measure: 'classes',
    currency: 'IDR',
    amount: '40000000',
    target_month: null,
    sort: 0,
    archived_at: null,
    created_at: t('01-01'),
    updated_at: t('01-01'),
    version: 1,
  });
  d.goal_classes.push({
    goal_id: 'g1',
    asset_class: 'cash',
    created_at: t('01-01'),
    updated_at: t('01-01'),
    version: 1,
  });
  d.notes.push({
    id: 'n1',
    goal_id: 'g1',
    month: '2026-11',
    kind: 'lesson',
    text: 'x',
    created_at: t('11-30'),
    updated_at: t('11-30'),
    version: 1,
  });
  d.life_events.push({
    id: 'l1',
    month: '2026-10',
    name: 'Roof',
    created_at: t('10-01'),
    updated_at: t('10-01'),
    version: 1,
  });
  d.assets.push({
    id: 'a1',
    name: 'House',
    kind: 'property',
    currency: 'IDR',
    rate_pct: '5',
    acquired_month: '2025-04',
    sold_month: null,
    sort: 0,
    created_at: t('04-01'),
    updated_at: t('04-01'),
    version: 1,
  });
  d.asset_values.push({
    id: 'v1',
    asset_id: 'a1',
    month: '2025-04',
    value: '1350000000',
    source: 'purchase',
    created_at: t('04-01'),
    updated_at: t('04-01'),
    version: 1,
  });
  d.display_currencies.push({
    code: 'USD',
    sort: 0,
    created_at: t('01-01'),
    updated_at: t('01-01'),
    version: 1,
  });
  return d;
}
const file = (data: BackupData) => ({
  format: 'clovolio-backup',
  version: 1,
  appVersion: '0.4.0',
  exportedAt: t('12-01'),
  baseCurrency: 'IDR',
  household: { name: 'Home' },
  members: [],
  data,
});

describe('validateBackup', () => {
  it('accepts a good file and counts rows', () => {
    const v = validateBackup(file(sample()));
    expect(v.ok).toBe(true);
    if (v.ok)
      expect(v.counts).toMatchObject({
        platforms: 1,
        holdings: 1,
        checkins: 1,
        checkin_values: 1,
        goals: 1,
        notes: 1,
      });
    expect(BACKUP_TABLES).toContain('import_profiles');
  });
  it('rejects wrong format, version, shapes, broken links, duplicates and too many rows', () => {
    const errs = (x: unknown, limits?: { maxRows?: number }) => {
      const v = validateBackup(x, limits);
      return v.ok ? [] : v.errors.map((e) => e.code);
    };
    expect(errs(null)).toEqual(['not_a_backup']);
    expect(errs({ ...file(sample()), format: 'other' })).toEqual(['not_a_backup']);
    expect(errs({ ...file(sample()), version: 2 })).toEqual(['unsupported_version']);
    expect(errs({ ...file(sample()), baseCurrency: 'ZZZ' })).toEqual(['bad_value']);
    expect(errs({ ...file(sample()), baseCurrency: undefined })).toEqual(['bad_value']);
    const missing = sample() as Record<string, unknown>;
    delete missing.holdings;
    expect(errs(file(missing as BackupData))).toEqual(['missing_table']);
    const bad = sample();
    bad.holdings[0]!.platform_id = 'nope';
    bad.checkin_values[0]!.amount = '1e5';
    bad.checkins.push({ ...bad.checkins[0]!, id: 'c2' });
    bad.goals.push({ ...bad.goals[0]! });
    (bad.life_events[0] as Record<string, unknown>).name = 5;
    expect(errs(file(bad)).sort()).toEqual(
      ['bad_reference', 'bad_value', 'bad_value', 'duplicate', 'duplicate'].sort(),
    );
    expect(errs(file(sample()), { maxRows: 3 })).toEqual(['too_many_rows']);
  });
});

describe('planMerge', () => {
  it('inserts everything into an empty server', () => {
    const p = planMerge(emptyBackupData(), sample());
    expect(p.summary.platforms).toEqual({ incoming: 1, new: 1, updated: 0, kept: 0 });
    expect(p.insert.holdings.map((h) => h.id)).toEqual(['h1']);
    expect(p.replaceChildren.checkins).toEqual(['c1']);
    expect(p.children.checkin_values).toHaveLength(1);
  });

  it('matches by natural key, remaps ids and lets the newer updated_at win', () => {
    const current = sample();
    // Same data on another server: different ids, newer November, older goal.
    const incoming = sample();
    incoming.platforms[0]!.id = 'P';
    incoming.holdings[0] = { ...incoming.holdings[0]!, id: 'H', platform_id: 'P' };
    incoming.checkins[0] = {
      ...incoming.checkins[0]!,
      id: 'C',
      updated_at: t('12-02'),
      note: 'newer',
    };
    incoming.checkin_values[0] = {
      ...incoming.checkin_values[0]!,
      checkin_id: 'C',
      holding_id: 'H',
      amount: '27000000',
    };
    incoming.checkin_rates[0] = { ...incoming.checkin_rates[0]!, checkin_id: 'C' };
    incoming.goals[0] = {
      ...incoming.goals[0]!,
      id: 'G',
      amount: '1',
      updated_at: '2025-01-01T00:00:00.000Z',
    };
    incoming.goal_classes[0] = { ...incoming.goal_classes[0]!, goal_id: 'G' };
    incoming.notes[0] = { ...incoming.notes[0]!, id: 'N', goal_id: 'G' };
    incoming.life_events.push({
      id: 'l2',
      month: '2026-07',
      name: 'Foundation',
      created_at: t('07-01'),
      updated_at: t('07-01'),
      version: 1,
    });

    const p = planMerge(current, incoming);
    expect(p.summary.platforms).toEqual({ incoming: 1, new: 0, updated: 0, kept: 1 });
    expect(p.summary.checkins).toEqual({ incoming: 1, new: 0, updated: 1, kept: 0 });
    expect(p.update.checkins).toMatchObject([{ id: 'c1', note: 'newer' }]);
    expect(p.children.checkin_values).toEqual([
      { ...incoming.checkin_values[0], checkin_id: 'c1', holding_id: 'h1' },
    ]);
    expect(p.replaceChildren.checkins).toEqual(['c1']);
    expect(p.summary.goals).toEqual({ incoming: 1, new: 0, updated: 0, kept: 1 });
    expect(p.replaceChildren.goals).toEqual([]);
    // The note has a new id but points at the existing goal.
    expect(p.insert.notes).toMatchObject([{ id: 'N', goal_id: 'g1' }]);
    expect(p.summary.life_events).toEqual({ incoming: 2, new: 1, updated: 0, kept: 1 });
    expect(p.summary.display_currencies).toEqual({ incoming: 1, new: 0, updated: 0, kept: 1 });
  });
  it('matches assets by name and their values by asset and month', () => {
    const current = sample();
    const incoming = sample();
    incoming.assets[0] = {
      ...incoming.assets[0]!,
      id: 'A',
      name: 'house ',
      rate_pct: '-2',
      updated_at: '2027-01-01T00:00:00.000Z',
    };
    incoming.asset_values[0] = { ...incoming.asset_values[0]!, id: 'V', asset_id: 'A' };
    incoming.asset_values.push({
      ...incoming.asset_values[0]!,
      id: 'V2',
      month: '2026-04',
      value: '1400000000',
      source: 'check',
    });
    const p = planMerge(current, incoming);
    expect(p.update.assets).toMatchObject([{ id: 'a1', rate_pct: '-2' }]);
    expect(p.summary.asset_values).toEqual({ incoming: 2, new: 1, updated: 0, kept: 1 });
    expect(p.insert.asset_values).toMatchObject([{ id: 'V2', asset_id: 'a1', month: '2026-04' }]);
  });
});

describe('every table', () => {
  function full(): BackupData {
    const d = sample();
    const c = { created_at: t('11-30'), updated_at: t('11-30'), version: 1 };
    d.checkin_moves.push({
      id: 'mv1',
      checkin_id: 'c1',
      holding_id: 'h1',
      source: 'new_money',
      amount: '1',
      ...c,
    });
    d.goal_history.push({
      id: 'gh1',
      goal_id: 'g1',
      month: '2026-11',
      field: 'amount',
      old_value: '1',
      new_value: '2',
      reason: null,
      ...c,
    });
    d.goal_plans.push({
      id: 'gp1',
      goal_id: 'g1',
      month: '2026-11',
      option: 'save',
      months: 3,
      text: '{}',
      resolved_at: null,
      ...c,
    });
    d.notes.push({
      id: 'n2',
      goal_id: null,
      month: '2026-11',
      kind: 'note',
      text: 'free note',
      ...c,
    });
    d.buys.push({
      id: 'b1',
      what: 'BTC',
      amount: '1',
      unit: 'IDR',
      pays_from: 'class:cash',
      status: 'logged',
      cooling_until: null,
      ...c,
    });
    d.household_settings.push({ key: 'reminders', value: '{}', ...c });
    d.import_profiles.push({ id: 'ip1', name: 'Sheet', layout: 'long', mapping: '{}', ...c });
    return d;
  }
  it('validates and drops unknown fields', () => {
    const d = full();
    (d.platforms[0] as Record<string, unknown>).household_id = 'evil';
    const v = validateBackup({ ...file(d), household: undefined });
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.file.data.platforms[0]).not.toHaveProperty('household_id');
      expect(v.file.household.name).toBe('');
      expect(Object.values(v.counts).every((n) => n >= 1)).toBe(true);
    }
  });
  it('rejects non-object rows and bad nullable values', () => {
    const d = full();
    (d.buys as unknown[]).push('nope');
    (d.goal_plans[0] as Record<string, unknown>).months = 1.5;
    (d.goals[0] as Record<string, unknown>).target_month = '2026-13';
    const v = validateBackup(file(d));
    expect((v.ok ? [] : v.errors.map((e) => e.code)).filter((c) => c === 'bad_value')).toHaveLength(
      3,
    );
  });
  it('plans every table into an empty server, and keeps everything when restoring the same file', () => {
    const p = planMerge(emptyBackupData(), full());
    for (const k of Object.keys(p.summary))
      expect(p.summary[k as keyof typeof p.summary].new, k).toBeGreaterThanOrEqual(1);
    const same = planMerge(full(), full());
    for (const [k, s] of Object.entries(same.summary)) expect(s.new + s.updated, k).toBe(0);
  });
  it('updates keyed rows when newer', () => {
    const cur = full();
    const inc = full();
    inc.display_currencies[0] = { ...inc.display_currencies[0]!, sort: 5, updated_at: t('12-30') };
    expect(planMerge(cur, inc).update.display_currencies).toMatchObject([{ code: 'USD', sort: 5 }]);
  });
});
