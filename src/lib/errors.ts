/** Typed application errors that map cleanly onto HTTP responses. */

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const NotFound = (message: string, details?: unknown) =>
  new AppError(404, 'not_found', message, details);

export const BadRequest = (message: string, details?: unknown) =>
  new AppError(400, 'bad_request', message, details);

export const Internal = (message: string, details?: unknown) =>
  new AppError(500, 'internal_error', message, details);
