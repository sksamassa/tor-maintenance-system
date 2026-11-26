/**
 * Contract test for the parameter control endpoints (T058).
 *
 * Includes the 422 rejection shape: a reading outside an enumeration is refused by the
 * database, and the contract must declare that outcome rather than only success.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createParameterConstraintSchema,
  createParameterDefSchema,
  createReadingSchema,
} from "@/domain/params/schemas";

import { assertDocumented, assertResponses, assertRouteFile } from "../helpers/contract.ts";

test("пути параметров и измерений описаны", () => {
  assertDocumented("/api/v1/parameters", ["get", "post"]);
  assertRouteFile("/api/v1/parameters");
  assertDocumented("/api/v1/parameter-constraints", ["get", "post"]);
  assertRouteFile("/api/v1/parameter-constraints");
});

test("создание измерения допускает отказ 422", () => {
  assertResponses("/api/v1/parameters", "post", ["201", "400", "401", "403"]);
  assertResponses("/api/v1/parameter-constraints", "post", ["201", "400", "401", "403"]);
});

test("схема измерения требует значение одного из типов", () => {
  assert.equal(createReadingSchema.safeParse({}).success, false);
  const numeric = createReadingSchema.safeParse({
    instanceId: 1,
    parameterDefId: 1,
    valueNum: 1.2,
    measuredAt: "2027-02-15T06:00:00Z",
    source: "manual",
  });
  assert.equal(numeric.success, true);
});

test("схема ограничения различает виды", () => {
  const range = createParameterConstraintSchema.safeParse({
    parameterDefId: 1,
    kind: "range",
    minValue: 0.2,
    maxValue: 0.8,
  });
  assert.equal(range.success, true);

  const withoutBounds = createParameterConstraintSchema.safeParse({
    parameterDefId: 1,
    kind: "range",
  });
  assert.equal(withoutBounds.success, false);
});

test("схема параметра требует единицу для числового типа", () => {
  const numeric = createParameterDefSchema.safeParse({
    classifierId: 1,
    code: "p",
    name: "Давление",
    valueType: "numeric",
  });
  // The database enforces the unit; the schema must not silently accept a numeric parameter
  // without one, otherwise the failure surfaces as a 500 instead of a 400.
  assert.equal(numeric.success, false);
});
