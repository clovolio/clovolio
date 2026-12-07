import { describe, expect, it } from 'vitest';
import { matchState, passwordStrength } from './password.ts';

describe('passwordStrength', () => {
  it('says nothing for an empty field', () => {
    expect(passwordStrength('', 10)).toBeNull();
  });
  it('is weak below the minimum length', () => {
    expect(passwordStrength('Ab1!x', 10)).toEqual({ level: 'weak', short: true });
  });
  it('is weak for long enough but plain passwords', () => {
    expect(passwordStrength('abcdefghij', 10)).toEqual({ level: 'weak', short: false });
    expect(passwordStrength('1234567890', 10)).toEqual({ level: 'weak', short: false });
    expect(passwordStrength('aaaaaaaaaaaaaaaaaaaa', 10)).toEqual({ level: 'weak', short: false });
  });
  it('is medium with two kinds of characters or 12+ characters', () => {
    expect(passwordStrength('abcdefgh12', 10)?.level).toBe('medium');
    expect(passwordStrength('abcdefghijkl', 10)?.level).toBe('medium');
  });
  it('is strong when long and mixed, or very long', () => {
    expect(passwordStrength('Abcdefgh12!x', 10)?.level).toBe('strong');
    expect(passwordStrength('correct horse battery', 10)?.level).toBe('strong');
  });
  it('uses the given minimum (backup passphrases need 8)', () => {
    expect(passwordStrength('abcdef12', 8)?.level).toBe('medium');
  });
});

describe('matchState', () => {
  it('waits while the confirm field is empty or still a prefix', () => {
    expect(matchState('secret-pass', '')).toBeNull();
    expect(matchState('secret-pass', 'secret')).toBeNull();
  });
  it('reports a match or a mismatch', () => {
    expect(matchState('secret-pass', 'secret-pass')).toBe('match');
    expect(matchState('secret-pass', 'secret-pasX')).toBe('mismatch');
    expect(matchState('secret-pass', 'secret-pass!')).toBe('mismatch');
  });
});
