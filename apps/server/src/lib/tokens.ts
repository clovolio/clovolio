import { createHash, randomBytes } from 'node:crypto';

/** Random 32-byte token, base64url. */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** Only the SHA-256 of a token is stored. */
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
