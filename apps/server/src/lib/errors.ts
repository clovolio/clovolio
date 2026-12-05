/** API errors are `{ error: { code, message, details? } }` with an HTTP status (doc 06 §8). */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code: string, message: string, details?: unknown) =>
  new AppError(400, code, message, details);
export const unauthorized = () => new AppError(401, 'unauthorized', 'Log in first.');
export const forbidden = (message = 'You cannot do that.') =>
  new AppError(403, 'forbidden', message);
export const notFound = (what = 'Record') => new AppError(404, 'not_found', `${what} not found.`);
export const conflict = (
  code = 'conflict',
  message = 'Someone changed this first. Reload and try again.',
) => new AppError(409, code, message);
