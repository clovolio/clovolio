import { describe, expect, it } from 'vitest';
import { groupTyping } from '../src/format.ts';

/** `|` marks the caret in both input and expected output. */
function typed(before: string, after: string, locale: 'en' | 'id' = 'en') {
  const prev = { text: before.replaceAll('|', ''), caret: before.indexOf('|') };
  const caret = after.indexOf('|');
  const r = groupTyping(after.replaceAll('|', ''), caret, locale, prev);
  return r.text.slice(0, r.caret) + '|' + r.text.slice(r.caret);
}

describe('groupTyping', () => {
  it('groups thousands as digits are typed (en)', () => {
    expect(typed('100|', '1000|')).toBe('1,000|');
    expect(typed('100,000|', '100,0000|')).toBe('1,000,000|');
    expect(typed('1,000,000|', '1,000,000.|')).toBe('1,000,000.|');
    expect(typed('1,000,000.1|', '1,000,000.11|')).toBe('1,000,000.11|');
  });

  it('uses the locale marks (id)', () => {
    expect(typed('100|', '1000|', 'id')).toBe('1.000|');
    expect(typed('1.000|', '1.000,|', 'id')).toBe('1.000,|');
    expect(typed('1.000,5|', '1.000,55|', 'id')).toBe('1.000,55|');
  });

  it('drops anything that is not a digit or the decimal mark', () => {
    expect(typed('12|', '12a|')).toBe('12|');
    expect(typed('12|', '12-|')).toBe('12|');
    expect(typed('12|', '12,|')).toBe('12|');
    expect(typed('1.000|', '1.000.|', 'id')).toBe('1.000|');
    expect(typed('1.5|', '1.5.|')).toBe('1.5|');
  });

  it('keeps the caret after the same digit when typing in the middle', () => {
    expect(typed('1|00,000', '19|00,000')).toBe('1,9|00,000');
    expect(typed('12,3|45', '12,30|45')).toBe('123,0|45');
  });

  it('deleting a separator deletes the digit before it', () => {
    expect(typed('1,|000', '1|000')).toBe('|0');
    expect(typed('12,|345', '12|345')).toBe('1|,345');
  });

  it('deleting a separator forward deletes the digit after it', () => {
    expect(typed('1|,000', '1|000')).toBe('1|00');
  });

  it('removes leading zeros but keeps one before the decimal mark', () => {
    expect(typed('0|', '00|')).toBe('0|');
    expect(typed('0|', '05|')).toBe('5|');
    expect(typed('0|', '0.|')).toBe('0.|');
    expect(typed('|', '.|')).toBe('.|');
  });

  it('formats pasted plain numbers', () => {
    expect(groupTyping('1500000.5', 9, 'en')).toEqual({ text: '1,500,000.5', caret: 11 });
    expect(groupTyping('', 0, 'en')).toEqual({ text: '', caret: 0 });
  });
});
