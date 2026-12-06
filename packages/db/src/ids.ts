import { monotonicFactory } from 'ulid';

const ulid = monotonicFactory();

/** New ULID id; ids made in the same millisecond still sort in creation order. */
export const newId = (): string => ulid();

/** Current time as an ISO-8601 UTC string. */
export const nowIso = (): string => new Date().toISOString();
