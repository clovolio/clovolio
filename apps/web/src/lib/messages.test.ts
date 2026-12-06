import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json' with { type: 'json' };
import id from '../../messages/id.json' with { type: 'json' };

const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('messages', () => {
  it('has every key in both en and id, with the same placeholders', () => {
    expect(Object.keys(id).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(en)) {
      expect(params((id as Record<string, string>)[k]!), k).toEqual(params(v));
      expect(String((id as Record<string, string>)[k]).trim(), k).not.toBe('');
    }
  });

  it('keeps Indonesian words out of the English messages', () => {
    for (const [k, v] of Object.entries(en)) expect(v, k).not.toMatch(/\bIngat\b/i);
  });
});
