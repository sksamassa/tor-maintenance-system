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
import {
  addEmergencyWorkSchema,
  createPlanSchema,
  recordExecutionSchema,
  updatePlanWorkSchema,
} from "@/domain/planning/schemas";
import {
  createFaultSchema,
  createFaultTypeSchema,
  createParameterConstraintSchema,
  createParameterDefSchema,
  createReadingSchema,
} from "@/domain/params/schemas";
import {
  createRoleAssignmentSchema,
  createRoleConstraintSchema,
} from "@/domain/org/schemas";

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

/** Plan lifecycle and work accounting (phase 4). */
function planningPaths(): Record<string, JsonSchema> {
  const planTag = "plans";
  const planIdParameters = idParameters();
  const planWorkParameters = [...planIdParameters, ...idParameters("workId")];

  /** A `POST` that advances the plan's state and takes no body. */
  const stateTransition = (operationId: string, summary: string): JsonSchema => ({
    tags: [planTag],
    operationId,
    summary,
    parameters: planIdParameters,
    responses: {
      "200": { description: "Состояние плана изменено." },
      ...errorResponses(401, 403, 404, 409, 422, 500),
    },
  });

  return {
    "/api/v1/plans": {
      get: {
        tags: [planTag],
        operationId: "listPlans",
        summary: "Планы ТОР (с фильтром по экземпляру изделия)",
        responses: {
          "200": { description: "Список планов." },
          ...errorResponses(401, 403, 500),
        },
      },
      post: {
        tags: [planTag],
        operationId: "createPlan",
        summary: "Сформировать план на период",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(createPlanSchema, "input")),
        },
        responses: {
          "201": { description: "План сформирован." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
    },
    "/api/v1/plans/{id}": {
      parameters: planIdParameters,
      get: {
        tags: [planTag],
        operationId: "getPlan",
        summary: "План с составом работ",
        responses: {
          "200": { description: "План найден." },
          ...errorResponses(401, 403, 404, 500),
        },
      },
    },
    "/api/v1/plans/{id}/issue": {
      post: stateTransition("issuePlan", "Выпустить план и зафиксировать состав работ"),
    },
    "/api/v1/plans/{id}/close": {
      post: stateTransition("closePlan", "Закрыть план"),
    },
    "/api/v1/plans/{id}/works": {
      parameters: planIdParameters,
      post: {
        tags: [planTag],
        operationId: "addEmergencyWork",
        summary: "Добавить внеплановую работу в выпущенный план",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(addEmergencyWorkSchema, "input")),
        },
        responses: {
          "201": { description: "Внеплановая работа добавлена." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
    },
    "/api/v1/plans/{id}/works/{workId}": {
      parameters: planWorkParameters,
      patch: {
        tags: [planTag],
        operationId: "updatePlanWork",
        summary: "Перенести или отменить работу",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(updatePlanWorkSchema, "input")),
        },
        responses: {
          "200": { description: "Работа изменена." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
    },
    "/api/v1/plans/{id}/works/{workId}/execution": {
      parameters: planWorkParameters,
      post: {
        tags: [planTag],
        operationId: "recordExecution",
        summary: "Зарегистрировать выполнение работы",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(recordExecutionSchema, "input")),
        },
        responses: {
          "201": { description: "Выполнение зарегистрировано." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
    },
  };
}

/** Organization model: roles, constraints and assignments (phase 6). */
function organizationPaths(): Record<string, JsonSchema> {
  const orgTag = "org";

  return {
    "/api/v1/roles": {
      get: {
        tags: [orgTag],
        operationId: "listRoles",
        summary: "Роли с исполнителями",
        responses: {
          "200": { description: "Список ролей." },
          ...errorResponses(401, 403, 500),
        },
      },
    },
    "/api/v1/role-constraints": {
      get: {
        tags: [orgTag],
        operationId: "listRoleConstraints",
        summary: "Ограничения на назначение ролей",
        responses: {
          "200": { description: "Список ограничений." },
          ...errorResponses(401, 403, 500),
        },
      },
      post: {
        tags: [orgTag],
        operationId: "createRoleConstraint",
        summary: "Добавить ограничение на роль",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(createRoleConstraintSchema, "input")),
        },
        responses: {
          "201": { description: "Ограничение добавлено." },
          ...errorResponses(400, 401, 403, 404, 422, 500),
        },
      },
    },
    "/api/v1/role-assignments": {
      get: {
        tags: [orgTag],
        operationId: "listRoleAssignments",
        summary: "Назначения ролей",
        responses: {
          "200": { description: "Список назначений." },
          ...errorResponses(401, 403, 500),
        },
      },
      post: {
        tags: [orgTag],
        operationId: "createRoleAssignment",
        summary: "Назначить роль исполнителю (проверяется ограничениями)",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(createRoleAssignmentSchema, "input")),
        },
        responses: {
          "201": { description: "Роль назначена." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
    },
  };
}

/** Parameter control and fault accounting (phase 5). */
function parametersPaths(): Record<string, JsonSchema> {
  const tag = "parameters";

  return {
    "/api/v1/parameters": {
      get: {
        tags: [tag],
        operationId: "listParameters",
        summary: "Определения параметров",
        responses: {
          "200": { description: "Список параметров." },
          ...errorResponses(401, 403, 500),
        },
      },
      post: {
        tags: [tag],
        operationId: "createParameterDef",
        summary: "Объявить параметр класса объектов",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(createParameterDefSchema, "input")),
        },
        responses: {
          "201": { description: "Параметр объявлен." },
          ...errorResponses(400, 401, 403, 404, 409, 500),
        },
      },
    },
    "/api/v1/instances/{id}/readings": {
      parameters: idParameters(),
      get: {
        tags: [tag],
        operationId: "listInstanceReadings",
        summary: "Результаты контроля параметров экземпляра",
        responses: {
          "200": { description: "Список измерений с признаком допуска." },
          ...errorResponses(401, 403, 404, 500),
        },
      },
      post: {
        tags: [tag],
        operationId: "createReading",
        summary: "Зарегистрировать измерение (422 вне перечня допустимых)",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(createReadingSchema, "input")),
        },
        responses: {
          "201": { description: "Измерение сохранено; признак допуска вычислен базой." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
    },
    "/api/v1/parameter-constraints": {
      get: {
        tags: [tag],
        operationId: "listParameterConstraints",
        summary: "Ограничения параметра (параметр parameterDefId)",
        responses: {
          "200": { description: "Список ограничений." },
          ...errorResponses(400, 401, 403, 500),
        },
      },
      post: {
        tags: [tag],
        operationId: "createParameterConstraint",
        summary: "Объявить ограничение на значение параметра",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(createParameterConstraintSchema, "input")),
        },
        responses: {
          "201": { description: "Ограничение объявлено." },
          ...errorResponses(400, 401, 403, 404, 409, 422, 500),
        },
      },
    },
    "/api/v1/fault-types": {
      get: {
        tags: [tag],
        operationId: "listFaultTypes",
        summary: "Классификатор неисправностей",
        responses: {
          "200": { description: "Список видов неисправностей." },
          ...errorResponses(401, 403, 500),
        },
      },
      post: {
        tags: [tag],
        operationId: "createFaultType",
        summary: "Добавить вид неисправности",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(createFaultTypeSchema, "input")),
        },
        responses: {
          "201": { description: "Вид неисправности добавлен." },
          ...errorResponses(400, 401, 403, 409, 500),
        },
      },
    },
    "/api/v1/faults": {
      get: {
        tags: [tag],
        operationId: "listFaults",
        summary: "Неисправности экземпляра (параметр instanceId)",
        responses: {
          "200": { description: "Список зафиксированных неисправностей." },
          ...errorResponses(400, 401, 403, 500),
        },
      },
      post: {
        tags: [tag],
        operationId: "createFault",
        summary: "Зафиксировать неисправность",
        requestBody: {
          required: true,
          content: jsonContent(toJsonSchema(createFaultSchema, "input")),
        },
        responses: {
          "201": { description: "Неисправность зафиксирована." },
          ...errorResponses(400, 401, 403, 404, 409, 500),
        },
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
      { name: "plans", description: "Планы ТОР и учёт выполнения" },
      { name: "org", description: "Организация ТОР: роли и ограничения" },
      { name: "parameters", description: "Параметры, контроль и неисправности" },
    ],
    paths: {
      "/api/v1/health": { get: healthOperation() },
      "/api/v1/auth/login": { post: loginOperation() },
      "/api/v1/auth/session": { get: sessionOperation() },
      ...normativePaths(),
      ...planningPaths(),
      ...organizationPaths(),
      ...parametersPaths(),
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
