import { NextResponse } from "next/server";
import type { ZodType } from "zod";

import { ValidationError, toErrorResponse } from "@/shared/errors";

/**
 * Route-handler plumbing shared by every endpoint.
 *
 * Two jobs: turn thrown domain errors into the documented error envelope, and parse
 * request bodies with the same Zod schemas that describe them in the OpenAPI contract.
 */

/** Parse a JSON body, mapping malformed JSON and validation failures to 400. */
export async function readJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ValidationError("Тело запроса должно быть корректным JSON");
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError("Некорректные данные запроса", {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  return parsed.data;
}

/** Read a query parameter as a positive integer, or undefined. */
export function intParam(url: URL, name: string): number | undefined {
  const value = url.searchParams.get(name);
  if (value === null) {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError(`Параметр ${name} должен быть положительным целым числом`);
  }
  return parsed;
}

/** Read a path segment as a positive integer, or throw 400. */
export function idSegment(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ValidationError("Идентификатор должен быть положительным целым числом");
  }
  return parsed;
}

/**
 * Wrap a handler so that AppError becomes the documented envelope and anything
 * unexpected becomes an opaque 500 (never leaking internals).
 */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    try {
      return await handler(...args);
    } catch (error) {
      const { status, body } = toErrorResponse(error);
      return NextResponse.json(body, { status });
    }
  };
}

export function json(data: unknown, status = 200): Response {
  return NextResponse.json(data, { status });
}
