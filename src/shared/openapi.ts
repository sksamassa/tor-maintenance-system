/* eslint-disable max-lines-per-function -- The OpenAPI path table is declarative data,
   not logic: each entry is an independent path item, and splitting it across functions
   would scatter one document across several places without reducing complexity. */

import { z } from "zod";

import {
  addResourceSchema,
  appendTemplateWorkSchema,
  createClassifierSchema,
  createTemplateSchema,
  createWorkTypeSchema,
  updateClassifierSchema,
  updateTemplateSchema,
  updateWorkTypeSchema,
} from "@/domain/normative/schemas";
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

/** Path-item parameters shared by every `{id}` route. */
function idParameters(name = "id"): JsonSchema[] {
  return [{ name, in: "path", required: true, schema: { type: "integer", minimum: 1 } }];
}

/** `GET` + `POST` path item for a collection endpoint. */
function collectionPath(options: {
  tag: string;
  listId: string;
  createId: string;
  createSchema: z.ZodType;
  description: string;
}): JsonSchema {
  return {
    get: {
      tags: [options.tag],
      operationId: options.listId,
      summary: options.description,
      responses: {
        "200": { description: "Список записей." },
        ...errorResponses(401, 403, 500),
      },
    },
    post: {
      tags: [options.tag],
      operationId: options.createId,
      summary: `Создать: ${options.description}`,
      requestBody: {
        required: true,
        content: jsonContent(toJsonSchema(options.createSchema, "input")),
      },
      responses: {
        "201": { description: "Запись создана." },
        ...errorResponses(400, 401, 403, 404, 409, 422, 500),
      },
    },
  };
}

/** `GET` + `PATCH` path item for an item endpoint. */
function itemPath(options: {
  tag: string;
  getId: string;
  patchId: string;
  patchSchema: z.ZodType;
}): JsonSchema {
  return {
    parameters: idParameters(),
    get: {
      tags: [options.tag],
      operationId: options.getId,
      summary: "Получить запись по идентификатору",
      responses: {
        "200": { description: "Запись найдена." },
        ...errorResponses(401, 403, 404, 500),
      },
    },
    patch: {
      tags: [options.tag],
      operationId: options.patchId,
      summary: "Изменить запись",
      requestBody: {
        required: true,
        content: jsonContent(toJsonSchema(options.patchSchema, "input")),
      },
      responses: {
        "200": { description: "Запись изменена." },
        ...errorResponses(400, 401, 403, 404, 409, 422, 500),
      },
    },
  };
}

function normativePaths(): Record<string, JsonSchema> {
  const classifiers = {
    tag: "classifiers",
    listId: "listClassifiers",
    createId: "createClassifier",
    createSchema: createClassifierSchema,
    description: "Классификатор объектов ТОР",
  };
  const workTypes = {
    tag: "work-types",
    listId: "listWorkTypes",
    createId: "createWorkType",
    createSchema: createWorkTypeSchema,
    description: "Классификатор видов работ ТОР",
  };
  const templates = {
    tag: "templates",
    listId: "listTemplates",
    createId: "createTemplate",
    createSchema: createTemplateSchema,
    description: "Шаблоны ТОР",
  };

  return {
    "/api/v1/classifiers": collectionPath(classifiers),
    "/api/v1/classifiers/{id}": itemPath({
      tag: "classifiers",
      getId: "getClassifier",
      patchId: "updateClassifier",
      patchSchema: updateClassifierSchema,
    }),
    "/api/v1/work-types": collectionPath(workTypes),
    "/api/v1/work-types/{id}": {
      ...itemPath({
        tag: "work-types",
        getId: "getWorkType",
        patchId: "updateWorkType",
        patchSchema: updateWorkTypeSchema,
      }),
      delete: {
        tags: ["work-types"],
        operationId: "deleteWorkType",
        summary: "Удалить вид работ (409, если используется)",
        parameters: idParameters(),
        responses: {
          "204": { description: "Вид работ удалён." },
          ...errorResponses(401, 403, 404, 409, 500),
        },
      },
    },
    "/api/v1/templates": collectionPath(templates),
    "/api/v1/templates/{id}": itemPath({
      tag: "templates",
      getId: "getTemplate",
      patchId: "updateTemplate",
      patchSchema: updateTemplateSchema,
    }),
    "/api/v1/templates/{id}/works": {
      parameters: idParameters(),
      get: {
        tags: ["templates"],
        operationId: "listTemplateWorks",
        summary: "Работы шаблона в порядке следования",
        responses: {
          "200": { description: "Список работ." },
          ...errorResponses(401, 403, 404, 500),
        },
      },
      post: {
        tags: ["templates"],
        operationId: "appendTemplateWork",
        summary: "Добавить работу в конец шаблона",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(appendTemplateWorkSchema, "input")),
        },
        responses: {
          "201": { description: "Работа добавлена." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
    },
    "/api/v1/templates/{id}/works/{workId}/resources": {
      parameters: idParameters("workId"),
      post: {
        tags: ["templates"],
        operationId: "addTemplateWorkResource",
        summary: "Указать требуемый ресурс работы",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(addResourceSchema, "input")),
        },
        responses: {
          "201": { description: "Ресурс добавлен." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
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
      { name: "classifiers", description: "Классификатор объектов ТОР" },
      { name: "work-types", description: "Классификатор видов работ ТОР" },
      { name: "templates", description: "Шаблоны ТОР (маршрутные технологии)" },
    ],
    paths: {
      "/api/v1/health": { get: healthOperation() },
      "/api/v1/auth/login": { post: loginOperation() },
      "/api/v1/auth/session": { get: sessionOperation() },
      ...normativePaths(),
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
