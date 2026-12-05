/** Typed API client generated from the server's OpenAPI spec (openapi-typescript + openapi-fetch). */
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export type { paths, components };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const api = createClient<paths>({
  baseUrl: '',
  credentials: 'same-origin',
  // CSRF: every mutating request carries this header (doc 06 §11.2).
  headers: { 'X-Requested-With': 'clovolio' },
});

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Return data or throw ApiError with the server's `{ error: { code, message } }`. */
export async function unwrap<T>(p: Promise<Result<T>>): Promise<T> {
  let r: Result<T>;
  try {
    r = await p;
  } catch {
    throw new ApiError(0, 'network', 'Could not reach the server.');
  }
  if (r.response.ok) return r.data as T;
  const e = (
    r.error as { error?: { code?: string; message?: string; details?: unknown } } | undefined
  )?.error;
  throw new ApiError(
    r.response.status,
    e?.code ?? 'error',
    e?.message ?? r.response.statusText,
    e?.details,
  );
}
