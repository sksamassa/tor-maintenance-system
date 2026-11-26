/**
 * Shared assertions for API contract suites.
 *
 * The contract is the OpenAPI document the application serves at /api/openapi.json. These
 * helpers compare it with the routes that actually exist, so a documented endpoint without a
 * handler — or a handler nobody documented — fails here instead of being discovered by a
 * client.
 *
 * Suites run under `node --import ./tests/helpers/register-alias.mjs`.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { buildOpenApiDocument } from "@/shared/openapi";

interface Operation {
  operationId?: string;
  responses?: Record<string, unknown>;
  requestBody?: unknown;
}

export interface PathItem {
  [method: string]: Operation | unknown;
}

/** The documented paths, as declared in the served document. */
export function documentedPaths(): Map<string, PathItem> {
  const document = buildOpenApiDocument() as {
    paths?: Record<string, PathItem>;
  };
  const paths = document.paths ?? {};
  return new Map(Object.entries(paths));
}

/** Assert a path is documented and describes the given HTTP methods. */
export function assertDocumented(path: string, methods: string[]): void {
  const item = documentedPaths().get(path);
  assert.ok(item, `путь ${path} отсутствует в OpenAPI`);
  for (const method of methods) {
    assert.ok(item[method], `у ${path} не описан метод ${method}`);
  }
}

/** Assert the App Router file for a documented path exists. */
export function assertRouteFile(path: string): void {
  // OpenAPI writes dynamic segments as {id}; the App Router names the folder [id].
  const relative = path.replace(/^\/api\//, "").replace(/\{(\w+)\}/g, "[$1]");
  const routePath = join(process.cwd(), "app", "api", relative, "route.ts");
  assert.ok(existsSync(routePath), `нет файла маршрута для ${path}: ${routePath}`);
}

/** Assert a documented path declares the given response codes. */
export function assertResponses(path: string, method: string, codes: string[]): void {
  const item = documentedPaths().get(path);
  assert.ok(item, `путь ${path} отсутствует в OpenAPI`);
  const operation = item[method] as Operation | undefined;
  assert.ok(operation, `у ${path} не описан метод ${method}`);
  const responses = operation.responses ?? {};
  for (const code of codes) {
    assert.ok(responses[code], `у ${path} ${method} не описан ответ ${code}`);
  }
}
