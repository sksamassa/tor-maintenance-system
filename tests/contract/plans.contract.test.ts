/**
 * Contract test for the planning endpoints (T044).
 *
 * Plans are the only resource with sub-resources (works, executions), so the suite also
 * checks that every documented path under /api/v1/plans has a handler.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { createPlanSchema, updatePlanWorkSchema } from "@/domain/planning/schemas";

import { assertDocumented, assertResponses, assertRouteFile, documentedPaths } from "../helpers/contract.ts";

test("основной путь планов описывает чтение и создание", () => {
  assertDocumented("/api/v1/plans", ["get", "post"]);
  assertRouteFile("/api/v1/plans");
  assertResponses("/api/v1/plans", "post", ["201", "400", "401", "403"]);
});

test("подресурсы планов описаны и реализованы", () => {
  const planPaths = [...documentedPaths().keys()].filter((path) =>
    path.startsWith("/api/v1/plans"),
  );
  assert.ok(planPaths.length >= 1, "в OpenAPI нет ни одного пути планов");
  for (const path of planPaths) {
    assertRouteFile(path);
  }
});

test("схема создания плана требует период", () => {
  assert.equal(createPlanSchema.safeParse({}).success, false);
  const valid = createPlanSchema.safeParse({
    instanceId: 1,
    periodStart: "2027-01-01",
    periodEnd: "2027-03-31",
  });
  assert.equal(valid.success, true);
});

test("схема изменения работы отклоняет неизвестный статус", () => {
  const bad = updatePlanWorkSchema.safeParse({ status: "не_существует" });
  assert.equal(bad.success, false);
  const good = updatePlanWorkSchema.safeParse({ status: "done" });
  assert.equal(good.success, true);
});
