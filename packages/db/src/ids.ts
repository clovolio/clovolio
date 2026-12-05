import { ulid } from 'ulid';

/** New ULID id (doc 06 §6). */
export const newId = (): string => ulid();

/** Current time as an ISO-8601 UTC string. */
export const nowIso = (): string => new Date().toISOString();
