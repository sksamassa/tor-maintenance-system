/**
 * Error envelope shared by every API route (see contracts/openapi.yaml).
 *
 * Shape: { error: { code, message, details? } }
 */

export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "UNPROCESSABLE_ENTITY"
  | "INTERNAL_ERROR";

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}

/** Base class for errors that map onto a specific HTTP status. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: ErrorCode,
    status: number,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.status = status;
    this.details = details;
  }

  toEnvelope(): ErrorEnvelope {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export class ValidationError extends AppError {
  constructor(message = "Некорректные данные запроса", details?: Record<string, unknown>) {
    super("BAD_REQUEST", 400, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Требуется аутентификация") {
    super("UNAUTHORIZED", 401, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Недостаточно прав для выполнения операции") {
    super("FORBIDDEN", 403, message);
  }
}

export class NotFoundError extends AppError {
  constructor(entity: string, id: number | string) {
    super("NOT_FOUND", 404, `${entity} не найден`, { id });
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("CONFLICT", 409, message, details);
  }
}

export class UnprocessableEntityError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("UNPROCESSABLE_ENTITY", 422, message, details);
  }
}

/**
 * Map any thrown value to an error envelope plus HTTP status.
 *
 * Unknown throwables become a generic 500 so internal details never leak to clients
 * (constitution, Principle I).
 */
export function toErrorResponse(error: unknown): { status: number; body: ErrorEnvelope } {
  if (error instanceof AppError) {
    return { status: error.status, body: error.toEnvelope() };
  }

  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "Внутренняя ошибка сервера",
      },
    },
  };
}

/**
 * Text to show the person who submitted a form.
 *
 * Only `AppError` carries a message written for humans; anything else may be a driver
 * message or a stack fragment, so it degrades to the caller's fallback sentence
 * (constitution, Principle I). The API keeps using `toErrorResponse`, which applies the
 * same rule for machine clients.
 */
export function userMessage(error: unknown, fallback: string): string {
  return error instanceof AppError ? error.message : fallback;
}

/**
 * Resolve to null only when the failure is "not found"; rethrow anything else.
 *
 * A page wants to render 404 for a missing record, but swallowing every error would report
 * a database outage as a missing plan. Only `NOT_FOUND` becomes null here.
 */
export async function orNotFound<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AppError && error.status === 404) {
      return null;
    }
    throw error;
  }
}
