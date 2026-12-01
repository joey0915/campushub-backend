/**
 * Typed domain error. Services throw these instead of touching `res`, and the
 * central error middleware maps `statusCode` onto the HTTP response — so no
 * string matching on error messages anywhere (AGENTS.md §4).
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;

  public constructor(message: string, statusCode: number, code: string, isOperational = true) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, new.target);
  }
}

export class ValidationError extends AppError {
  public constructor(message: string) {
    super(message, 400, 'VALIDATION_ERROR');
  }
}

/** No usable credentials: the bearer token is missing, malformed, wrongly signed or expired. */
export class UnauthorizedError extends AppError {
  public constructor(message: string) {
    super(message, 401, 'UNAUTHORIZED');
  }
}

/** The caller is known but may not perform this operation on this object. */
export class ForbiddenError extends AppError {
  public constructor(message = 'You may only act on your own reservations.') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  public constructor(message: string) {
    super(message, 404, 'NOT_FOUND');
  }
}

/** The request is valid but clashes with current state; `code` says how (e.g. DOUBLE_BOOKING). */
export class ConflictError extends AppError {
  public constructor(message: string, code: string) {
    super(message, 409, code);
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
