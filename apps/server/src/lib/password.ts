import { hash, verify } from '@node-rs/argon2';

// Algorithm.Argon2id from @node-rs/argon2 (a const enum, which erasable TS cannot import).
const ARGON2ID = 2;

/** Argon2id parameters (doc 06 §11.2). Stored per user so they can be raised later. */
export const PASSWORD_PARAMS = { m: 19456, t: 2, p: 1 } as const;
export type PasswordParams = { m: number; t: number; p: number };

export const MIN_PASSWORD_LENGTH = 10;

export async function hashPassword(password: string, params: PasswordParams = PASSWORD_PARAMS) {
  const h = await hash(password, {
    algorithm: ARGON2ID,
    memoryCost: params.m,
    timeCost: params.t,
    parallelism: params.p,
  });
  return { hash: h, params: JSON.stringify(params) };
}

export function verifyPassword(stored: string, password: string): Promise<boolean> {
  return verify(stored, password).catch(() => false);
}

export function needsRehash(storedParams: string): boolean {
  try {
    const p = JSON.parse(storedParams) as PasswordParams;
    return p.m !== PASSWORD_PARAMS.m || p.t !== PASSWORD_PARAMS.t || p.p !== PASSWORD_PARAMS.p;
  } catch {
    return true;
  }
}

// Verified against for unknown emails so both paths take about the same time.
let dummy: Promise<string> | undefined;
export function dummyHash(): Promise<string> {
  dummy ??= hashPassword('not-a-real-password-just-timing').then((x) => x.hash);
  return dummy;
}
