import { z } from "zod";

import {
  errorEnvelopeSchema,
  loginRequestSchema,
  sessionResponseSchema,
} from "@/shared/zod-primitives";

/**
 * OpenAPI 3.1 document, generated from the same Zod schemas that validate requests.
 *
 * Zod 4 can emit JSON Schema directly (`z.toJSONSchema`), so the contract needs no
 * second source of truth: a route's validator and its documented schema are the same
 * object (constitution, Principle III).
 *
 * Coverage grows with the phases. Phase 2 documents authentication and the session;
 * remaining operations are added with the endpoints that implement them.
 */

type JsonSchema = Record<string, unknown>;

/** Convert a Zod schema to a JSON Schema node for the 2020-12 dialect. */
function toJsonSchema(schema: z.ZodType, direction: "input" | "output" = "output"): JsonSchema {
  return z.toJSONSchema(schema, { io: direction }) as JsonSchema;
}

/** `application/json` content wrapper for a schema. */
function jsonContent(schema: JsonSchema): JsonSchema {
  return { "application/json": { schema } };
}

/** Standard error response bodies, reused by every operation. */
function errorResponses(...codes: number[]): Record<string, JsonSchema> {
  const descriptions: Record<number, string> = {
    400: "Некорректные данные запроса.",
    401: "Требуется аутентификация.",
    403: "Недостаточно прав.",
    404: "Объект не найден.",
    409: "Конфликт состояния.",
    422: "Значение нарушает ограничение.",
    500: "Внутренняя ошибка.",
  };

  return Object.fromEntries(
    codes.map((code) => [
      String(code),
      { description: descriptions[code] ?? "Ошибка.", content: jsonContent(toJsonSchema(errorEnvelopeSchema)) },
    ]),
  );
}

function healthOperation(): JsonSchema {
  return {
    tags: ["meta"],
    operationId: "getHealth",
    summary: "Проверка работоспособности",
    description: "Возвращает состояние приложения и доступность базы данных.",
    security: [],
    responses: {
      "200": {
        description: "Приложение отвечает.",
        content: jsonContent({
          type: "object",
          required: ["status", "database"],
          properties: {
            status: { type: "string", enum: ["ok", "degraded"] },
            database: { type: "boolean" },
          },
        }),
      },
      ...errorResponses(500),
    },
  };
}

function loginOperation(): JsonSchema {
  return {
    tags: ["auth"],
    operationId: "login",
    summary: "Вход в систему",
    description:
      "Проверяет учётные данные (Argon2id) и открывает сессию в cookie tor_session.",
    security: [],
    requestBody: {
      required: true,
      content: jsonContent(toJsonSchema(loginRequestSchema, "input")),
    },
    responses: {
      "200": {
        description: "Сессия открыта.",
        content: jsonContent(toJsonSchema(sessionResponseSchema)),
      },
      ...errorResponses(400, 401),
    },
  };
}

function sessionOperation(): JsonSchema {
  return {
    tags: ["auth"],
    operationId: "getSession",
    summary: "Текущий пользователь",
    description: "Возвращает сведения о пользователе текущей сессии или null.",
    security: [],
    responses: {
      "200": {
        description: "Состояние сессии.",
        content: jsonContent(toJsonSchema(sessionResponseSchema)),
      },
      ...errorResponses(500),
    },
  };
}

export function buildOpenApiDocument(): Record<string, unknown> {
  return {
    openapi: "3.1.0",
    jsonSchemaDialect: "https://json-schema.org/draft/2020-12/schema",
    info: {
      title: "ТОиР Management System API",
      version: "0.1.0",
      description:
        "API универсальной системы поддержки задач управления техническим обслуживанием " +
        "и ремонтом (ТОиР). Терминология — по ГОСТ 18322.",
    },
    servers: [{ url: "/", description: "Текущее развёртывание" }],
    security: [{ sessionCookie: [] }],
    tags: [
      { name: "auth", description: "Аутентификация и сессия" },
      { name: "meta", description: "Служебные операции" },
    ],
    paths: {
      "/api/v1/health": { get: healthOperation() },
      "/api/v1/auth/login": { post: loginOperation() },
      "/api/v1/auth/session": { get: sessionOperation() },
    },
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "tor_session",
          description:
            "Идентификатор серверной сессии, выдаваемый входом в систему и " +
            "отзываемый выходом из неё.",
        },
      },
      schemas: { Error: toJsonSchema(errorEnvelopeSchema) },
    },
  };
}
