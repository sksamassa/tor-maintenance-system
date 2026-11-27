import { z } from "zod";

/**
 * Shared Zod primitives used by every bounded context.
 *
 * These are the single source of truth for validation AND for the generated OpenAPI
 * document (constitution, Principle III): a request is validated with the same schema
 * that describes it in the contract.
 */

/** A positive integer surrogate key. Coerces path/query strings. */
export const idSchema = z.coerce
  .number()
  .int()
  .positive()
  .describe("Идентификатор записи: положительное целое число");

/** Text that must contain at least one non-whitespace character. */
export const requiredTextSchema = z
  .string()
  .trim()
  .min(1, "Значение не может быть пустым");

/** An e-mail address, normalised to lower case. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Некорректный адрес электронной почты");

/** An ISO-8601 timestamp with a timezone. */
export const timestampSchema = z.iso
  .datetime({ offset: true })
  .describe("Момент времени в формате ISO-8601 с указанием часового пояса");

/** A calendar date in YYYY-MM-DD form. */
export const dateOnlySchema = z.iso
  .date()
  .describe("Календарная дата в формате ГГГГ-ММ-ДД");

/** Pagination query parameters. */
export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

/** Error codes shared with src/shared/errors.ts and the OpenAPI contract. */
export const errorCodeSchema = z.enum([
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "UNPROCESSABLE_ENTITY",
  "INTERNAL_ERROR",
]);

export const errorEnvelopeSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

export const apiErrorSchema = errorEnvelopeSchema;

export type ErrorEnvelopeInput = z.infer<typeof errorEnvelopeSchema>;

/** Credentials submitted to the sign-in endpoint. */
export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Пароль обязателен"),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Role codes recognised by the application (see docs/glossary.md). */
export const roleCodeSchema = z.enum([
  "admin",
  "methodologist",
  "engineer",
  "planner",
  "executor",
]);

export type RoleCode = z.infer<typeof roleCodeSchema>;

/** The authenticated caller as returned by the session endpoint. */
export const sessionUserSchema = z.object({
  id: idSchema,
  email: z.string(),
  displayName: z.string(),
  roles: z.array(roleCodeSchema),
});

export type SessionUser = z.infer<typeof sessionUserSchema>;

export const sessionResponseSchema = z.object({
  user: sessionUserSchema.nullable(),
});

export type SessionResponse = z.infer<typeof sessionResponseSchema>;
