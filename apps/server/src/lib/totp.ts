/**
 * Two-step login (doc 01 §7.1, doc 06 §11.2): TOTP per RFC 6238 (SHA-1, 6 digits, 30 s), the
 * secret encrypted at rest (AES-256-GCM, key from SESSION_SECRET via HKDF), and single-use
 * recovery codes. Small enough to keep in-house instead of adding a dependency.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  randomInt,
} from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '');
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new RangeError('Not base32');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** RFC 4226 HOTP. */
export function hotp(key: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', key).update(msg).digest();
  const off = h[h.length - 1]! & 15;
  const bin = h.readUInt32BE(off) & 0x7fffffff;
  return String(bin % 10 ** digits).padStart(digits, '0');
}

/** 160-bit secret, base32 (what authenticator apps expect). */
export const newTotpSecret = (): string => base32Encode(randomBytes(20));

/** The matching time step (now, or one either side for clock drift), or null. */
export function verifyTotp(secret: string, code: string, now: Date): number | null {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const key = base32Decode(secret);
  const step = Math.floor(now.getTime() / 1000 / STEP);
  for (const s of [step, step - 1, step + 1]) if (hotp(key, s) === c) return s;
  return null;
}

export function otpauthUri(secret: string, email: string, server: string): string {
  const label = encodeURIComponent(`Clovolio (${server})`) + ':' + encodeURIComponent(email);
  return `otpauth://totp/${label}?secret=${secret}&issuer=Clovolio&algorithm=SHA1&digits=6&period=30`;
}

const keyFrom = (sessionSecret: string) =>
  Buffer.from(hkdfSync('sha256', sessionSecret, 'clovolio', 'totp-secret-v1', 32));

/** "v1.<iv>.<tag>.<data>" in base64url. */
export function encryptSecret(secret: string, sessionSecret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyFrom(sessionSecret), iv);
  const data = Buffer.concat([c.update(secret, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), data]
    .map((x) => (typeof x === 'string' ? x : x.toString('base64url')))
    .join('.');
}

export function decryptSecret(enc: string, sessionSecret: string): string {
  const [v, iv, tag, data] = enc.split('.');
  if (v !== 'v1' || !iv || !tag || !data) throw new Error('Unknown secret format');
  const d = createDecipheriv('aes-256-gcm', keyFrom(sessionSecret), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}

// No 0/o/1/l/i to avoid misreading.
const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const part = () =>
  Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');

export function newRecoveryCodes(): string[] {
  const set = new Set<string>();
  while (set.size < 8) set.add(`${part()}-${part()}`);
  return [...set];
}

/** Recovery codes are short, so they are hashed with a key from SESSION_SECRET (not plain SHA-256). */
export const hashRecoveryCode = (code: string, sessionSecret: string): string =>
  createHmac(
    'sha256',
    Buffer.from(hkdfSync('sha256', sessionSecret, 'clovolio', 'recovery-code-v1', 32)),
  )
    .update(normalizeRecoveryCode(code))
    .digest('hex');

export const normalizeRecoveryCode = (c: string) => c.trim().toLowerCase().replace(/\s/g, '');
