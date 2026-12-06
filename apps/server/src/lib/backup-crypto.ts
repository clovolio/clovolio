/**
 * Backup encryption (doc 01 §7.13, 06 §11.2): AES-256-GCM with a key derived from the passphrase
 * by Argon2id. The envelope carries the KDF parameters, a random salt and nonce, and the auth tag.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { hashRaw } from '@node-rs/argon2';

export const ENCRYPTED_FORMAT = 'clovolio-backup-encrypted';
const KDF = { m: 19456, t: 2, p: 1 };
const ARGON2ID = 2; // Algorithm.Argon2id (const enum in @node-rs/argon2)

export interface Envelope {
  format: typeof ENCRYPTED_FORMAT;
  version: 1;
  kdf: { alg: 'argon2id'; m: number; t: number; p: number; salt: string };
  cipher: { alg: 'aes-256-gcm'; iv: string; tag: string };
  data: string;
}

async function key(passphrase: string, salt: Buffer, k: { m: number; t: number; p: number }) {
  return hashRaw(passphrase, {
    algorithm: ARGON2ID,
    memoryCost: k.m,
    timeCost: k.t,
    parallelism: k.p,
    outputLen: 32,
    salt,
  });
}

export async function encryptBackup(plain: string, passphrase: string): Promise<Envelope> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', await key(passphrase, salt, KDF), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return {
    format: ENCRYPTED_FORMAT,
    version: 1,
    kdf: { alg: 'argon2id', ...KDF, salt: salt.toString('base64') },
    cipher: {
      alg: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: c.getAuthTag().toString('base64'),
    },
    data: data.toString('base64'),
  };
}

export class WrongPassphraseError extends Error {}

/** A file whose header does not match what Clovolio writes (edited or not a backup). */
export class BadEnvelopeError extends Error {}

const b64len = (s: unknown) => (typeof s === 'string' ? Buffer.from(s, 'base64').length : -1);

/** Refuse edited headers before deriving a key: huge Argon2 costs would exhaust the server. */
function checkEnvelope(env: Envelope) {
  const k = env.kdf as Partial<Envelope['kdf']> | undefined;
  const c = env.cipher as Partial<Envelope['cipher']> | undefined;
  const ok =
    k?.alg === 'argon2id' &&
    Number.isInteger(k.m) &&
    k.m! >= 8 * (k.p ?? 1) &&
    k.m! <= 65536 &&
    Number.isInteger(k.t) &&
    k.t! >= 1 &&
    k.t! <= 4 &&
    Number.isInteger(k.p) &&
    k.p! >= 1 &&
    k.p! <= 4 &&
    b64len(k.salt) === 16 &&
    c?.alg === 'aes-256-gcm' &&
    b64len(c.iv) === 12 &&
    b64len(c.tag) === 16 &&
    typeof env.data === 'string';
  if (!ok) throw new BadEnvelopeError('Unexpected backup header');
}

export async function decryptBackup(env: Envelope, passphrase: string): Promise<string> {
  checkEnvelope(env);
  const k = await key(passphrase, Buffer.from(env.kdf.salt, 'base64'), env.kdf);
  const d = createDecipheriv('aes-256-gcm', k, Buffer.from(env.cipher.iv, 'base64'));
  d.setAuthTag(Buffer.from(env.cipher.tag, 'base64'));
  try {
    return Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()]).toString('utf8');
  } catch {
    throw new WrongPassphraseError('Wrong passphrase or damaged file');
  }
}

export const isEnvelope = (x: unknown): x is Envelope =>
  !!x &&
  typeof x === 'object' &&
  (x as { format?: unknown }).format === ENCRYPTED_FORMAT &&
  (x as { version?: unknown }).version === 1;
