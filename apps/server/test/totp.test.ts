import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  decryptSecret,
  encryptSecret,
  hotp,
  newRecoveryCodes,
  newTotpSecret,
  otpauthUri,
  verifyTotp,
} from '../src/lib/totp.ts';

// RFC 6238 appendix B, SHA-1 seed "12345678901234567890", 8 digits.
const SEED = Buffer.from('12345678901234567890');
const T = (s: number) => new Date(s * 1000);

describe('totp', () => {
  it('matches the RFC 6238 test vectors', () => {
    expect(hotp(SEED, Math.floor(59 / 30), 8)).toBe('94287082');
    expect(hotp(SEED, Math.floor(1111111109 / 30), 8)).toBe('07081804');
    expect(hotp(SEED, Math.floor(1234567890 / 30), 8)).toBe('89005924');
    expect(hotp(SEED, Math.floor(20000000000 / 30), 8)).toBe('65353130');
  });

  it('base32 round trip (RFC 4648)', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    expect(base32Decode('mzxw 6ytb oi').toString()).toBe('foobar');
    const s = newTotpSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(s))).toBe(s);
  });

  it('verifies a 6-digit code within one step either side and returns the step', () => {
    const secret = base32Encode(SEED);
    const now = T(1111111109);
    const step = Math.floor(1111111109 / 30);
    const code = hotp(SEED, step, 6);
    expect(verifyTotp(secret, code, now)).toBe(step);
    expect(verifyTotp(secret, hotp(SEED, step - 1, 6), now)).toBe(step - 1);
    expect(verifyTotp(secret, hotp(SEED, step + 1, 6), now)).toBe(step + 1);
    expect(verifyTotp(secret, hotp(SEED, step + 2, 6), now)).toBeNull();
    expect(verifyTotp(secret, '12345', now)).toBeNull();
    expect(verifyTotp(secret, 'abcdef', now)).toBeNull();
    expect(verifyTotp(secret, ` ${code.slice(0, 3)} ${code.slice(3)} `, now)).toBe(step);
  });

  it('encrypts the secret at rest with a key from the session secret', () => {
    const key = 'k'.repeat(40);
    const enc = encryptSecret('JBSWY3DPEHPK3PXP', key);
    expect(enc).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(enc, key)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => decryptSecret(enc, 'x'.repeat(40))).toThrow();
  });

  it('makes 8 readable recovery codes and an otpauth URI', () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) expect(c).toMatch(/^[a-hj-km-np-z2-9]{5}-[a-hj-km-np-z2-9]{5}$/);
    expect(otpauthUri('JBSWY3DPEHPK3PXP', 'sari@example.com', 'Home server')).toBe(
      'otpauth://totp/Clovolio%20(Home%20server):sari%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Clovolio&algorithm=SHA1&digits=6&period=30',
    );
  });
});
