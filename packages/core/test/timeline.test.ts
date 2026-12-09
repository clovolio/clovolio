import { describe, expect, it } from 'vitest';
import { historyStats, timeline } from '../src/timeline.ts';

describe('timeline', () => {
  const months = [
    { month: '2026-09', total: '100' },
    { month: '2026-10', total: '80' },
    { month: '2026-11', total: null },
    { month: '2026-12', total: '120' },
  ];
  const events = [
    { id: 'a', month: '2026-07', name: 'Foundation' },
    { id: 'b', month: '2026-10', name: 'Roof' },
    { id: 'c', month: '2026-10', name: 'Haji top-up' },
  ];
  const illiquid = { '2026-10': '500', '2026-11': '510', '2026-12': '520' };
  it('stacks illiquid assets on liquid net worth, with events as pins, in month order', () => {
    const t = timeline({
      months: [...months].reverse(),
      lifeEvents: events,
      illiquid,
      loweredFloors: [{ month: '2026-12', goalName: 'Cash floor', from: '40', to: '36' }],
    });
    expect(t.bars.map((b) => [b.month, b.liquid, b.illiquid])).toEqual([
      ['2026-09', '100', '0'],
      ['2026-10', '80', '500'],
      ['2026-11', null, '510'],
      ['2026-12', '120', '520'],
    ]);
    expect(t.bars[1]!.events.map((e) => e.id)).toEqual(['b', 'c']);
    expect(t.bars[3]!.lowered).toEqual([
      { month: '2026-12', goalName: 'Cash floor', from: '40', to: '36' },
    ]);
    expect(t.max).toBe('640');
    expect(t.illiquidLatest).toBe('520');
  });
  it('is empty without check-ins', () => {
    expect(timeline({ months: [], lifeEvents: events, illiquid, loweredFloors: [] })).toMatchObject(
      {
        bars: [],
        max: '0',
        illiquidLatest: '0',
      },
    );
  });
});

describe('historyStats', () => {
  it('compares the latest month with the month before, a year ago and the peak', () => {
    const s = historyStats([
      { month: '2025-11', total: '100' },
      { month: '2025-12', total: '300' },
      { month: '2026-01', total: null },
      { month: '2026-11', total: '160' },
      { month: '2026-12', total: '150' },
    ]);
    expect(s).toEqual({
      latest: { month: '2026-12', total: '150' },
      vsPrevious: { abs: '-10', pct: '-6.3' },
      vsYearAgo: { abs: '-150', pct: '-50' },
      peak: { month: '2025-12', total: '300' },
      fromPeak: { abs: '-150', pct: '-50' },
    });
  });
  it('has no year comparison without that month, and no drop at the peak', () => {
    const s = historyStats([
      { month: '2026-10', total: '100' },
      { month: '2026-12', total: '120' },
    ]);
    expect(s?.vsPrevious).toEqual({ abs: '20', pct: '20' });
    expect(s?.vsYearAgo).toBeNull();
    expect(s?.peak).toEqual({ month: '2026-12', total: '120' });
    expect(s?.fromPeak).toBeNull();
  });
  it('keeps the first month of a tied peak; one month has nothing to compare', () => {
    const s = historyStats([
      { month: '2026-10', total: '100' },
      { month: '2026-11', total: '100' },
    ]);
    expect(s?.peak.month).toBe('2026-10');
    expect(s?.fromPeak).toEqual({ abs: '0', pct: '0' });
    expect(historyStats([{ month: '2026-10', total: '5' }])).toMatchObject({
      vsPrevious: null,
      vsYearAgo: null,
      fromPeak: null,
    });
  });
  it('is null without a month total', () => {
    expect(historyStats([])).toBeNull();
    expect(historyStats([{ month: '2026-10', total: null }])).toBeNull();
  });
});
