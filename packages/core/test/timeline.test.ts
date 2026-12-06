import { describe, expect, it } from 'vitest';
import { timeline } from '../src/timeline.ts';

describe('timeline', () => {
  const months = [
    { month: '2026-09', total: '100' },
    { month: '2026-10', total: '80' },
    { month: '2026-11', total: null },
    { month: '2026-12', total: '120' },
  ];
  const events = [
    { id: 'a', month: '2026-07', name: 'Foundation', category: 'house', amountBase: '35' },
    { id: 'b', month: '2026-10', name: 'Roof', category: 'house', amountBase: '20' },
    { id: 'c', month: '2026-10', name: 'Haji top-up', category: 'pilgrimage', amountBase: '5' },
  ];
  it('stacks cumulative life events on liquid net worth, in month order', () => {
    const t = timeline({
      months: [...months].reverse(),
      lifeEvents: events,
      loweredFloors: [{ month: '2026-12', goalName: 'Cash floor', from: '40', to: '36' }],
    });
    expect(t.bars.map((b) => [b.month, b.liquid, b.lifeCumulative])).toEqual([
      ['2026-09', '100', '35'],
      ['2026-10', '80', '60'],
      ['2026-11', null, '60'],
      ['2026-12', '120', '60'],
    ]);
    expect(t.bars[1]!.events.map((e) => e.id)).toEqual(['b', 'c']);
    expect(t.bars[3]!.lowered).toEqual([
      { month: '2026-12', goalName: 'Cash floor', from: '40', to: '36' },
    ]);
    expect(t.eventsBeforeFirst).toBe(1);
    expect(t.max).toBe('180');
    expect(t.lifeTotal).toBe('60');
  });
  it('is empty without check-ins', () => {
    expect(timeline({ months: [], lifeEvents: events, loweredFloors: [] })).toMatchObject({
      bars: [],
      max: '0',
      eventsBeforeFirst: 0,
      lifeTotal: '60',
    });
  });
});
