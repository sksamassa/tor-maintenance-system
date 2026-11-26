/**
 * Contract test for the organization endpoints (T071).
 *
 * Roles, their constraints, assignments and work-organisation variants are the four
 * documented resources of the organization model.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createRoleAssignmentSchema,
  createRoleConstraintSchema,
  scopeKindSchema,
} from "@/domain/org/schemas";

import { assertDocumented, assertResponses, assertRouteFile } from "../helpers/contract.ts";

const PATHS = [
  "/api/v1/roles",
  "/api/v1/role-constraints",
  "/api/v1/role-assignments",
  "/api/v1/org-variants",
];

test("пути модели организации описаны и реализованы", () => {
  for (const path of PATHS) {
    assertDocumented(path, ["get"]);
    assertRouteFile(path);
  }
});

test("изменяющие методы описаны там, где они есть", () => {
  for (const path of ["/api/v1/role-constraints", "/api/v1/role-assignments"]) {
    assertDocumented(path, ["post"]);
    assertResponses(path, "post", ["201", "400", "401", "403"]);
  }
});

test("область ограничения ограничена перечислением", () => {
  assert.equal(scopeKindSchema.safeParse("work_class").success, true);
  assert.equal(scopeKindSchema.safeParse("не_существует").success, false);
});

test("схемы ограничения и назначения отклоняют пустой набор полей", () => {
  assert.equal(createRoleConstraintSchema.safeParse({}).success, false);
  assert.equal(createRoleAssignmentSchema.safeParse({}).success, false);
});
test("схема назначения требует роль и пользователя", () => {
  assert.equal(createRoleAssignmentSchema.safeParse({}).success, false);
  const valid = createRoleAssignmentSchema.safeParse({
    roleId: 1,
    userId: 2,
    scopeKind: "work_class",
  });
  assert.equal(valid.success, true);
});
