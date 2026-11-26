/**
 * Contract test for the normative catalogue endpoints (T028).
 *
 * Classifiers, work types and templates are documented collections; this suite asserts that
 * each is in the served OpenAPI document, has a route file behind it, and that the creation
 * schemas reject an empty payload instead of passing it to the database.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createClassifierSchema,
  createTemplateSchema,
  createWorkTypeSchema,
} from "@/domain/normative/schemas";

import { assertDocumented, assertResponses, assertRouteFile, documentedPaths } from "../helpers/contract.ts";

const PATHS = ["/api/v1/classifiers", "/api/v1/work-types", "/api/v1/templates"];

test("пути нормативного каталога описаны и имеют обработчики", () => {
  for (const path of PATHS) {
    assertDocumented(path, ["get", "post"]);
    assertRouteFile(path);
  }
});

test("описаны ответы на ошибки, а не только успех", () => {
  for (const path of PATHS) {
    assertResponses(path, "get", ["200", "401", "403"]);
    assertResponses(path, "post", ["201", "400", "401", "403"]);
  }
});

test("ни один описанный путь не остался без файла маршрута", () => {
  for (const path of documentedPaths().keys()) {
    assertRouteFile(path);
  }
});

test("схемы создания отклоняют пустой набор полей", () => {
  assert.equal(createClassifierSchema.safeParse({}).success, false);
  assert.equal(createWorkTypeSchema.safeParse({}).success, false);
  assert.equal(createTemplateSchema.safeParse({}).success, false);
});
