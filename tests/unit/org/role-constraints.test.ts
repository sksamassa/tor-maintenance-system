/**
 * Unit tests for role-constraint evaluation (T069).
 *
 * Constraints are enforced by the trigger `check_role_assignment()`, so each test asserts
 * what that function does rather than what a service layer promises: three expression forms
 * are supported, and an unknown form must fail loudly instead of being ignored.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { withRollback, type Probe } from "../../helpers/node-db.ts";

async function createRole(probe: Probe, code: string, name: string): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    "insert into role (code, name, is_active) values ($1, $2, true) returning id",
    [code, name],
  );
  const row = rows[0];
  assert.ok(row, "роль не создана");
  return Number(row.id);
}

async function createUser(probe: Probe, email: string): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    "insert into app_user (email, password_hash, display_name) values ($1, 'test', $2) returning id",
    [email, "Тестовый пользователь"],
  );
  const row = rows[0];
  assert.ok(row, "пользователь не создан");
  return Number(row.id);
}

async function constrain(probe: Probe, roleId: number, expression: string): Promise<void> {
  await probe.query(
    `insert into role_constraint (role_id, scope_kind, scope_id, expression)
     values ($1, 'work_class', null, $2)`,
    [roleId, expression],
  );
}

async function assign(probe: Probe, roleId: number, userId: number): Promise<void> {
  await probe.query(
    `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
     values ($1, $2, 'work_class', null, current_date)`,
    [roleId, userId],
  );
}

test("forbid_role запрещает назначение пользователю, уже имеющему указанную роль", async () => {
  await withRollback(async (probe) => {
    const adminRole = await createRole(probe, "c_admin", "Администратор");
    const executorRole = await createRole(probe, "c_executor", "Исполнитель");
    const userId = await createUser(probe, "forbid@example.com");

    await assign(probe, adminRole, userId);
    await constrain(probe, executorRole, "forbid_role:c_admin");

    await probe.expectReject(
      `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
       values ($1, $2, 'work_class', null, current_date)`,
      [executorRole, userId],
      "пользователь уже имеет роль c_admin",
    );
  });
});

test("requires_role требует наличия другой роли у пользователя", async () => {
  await withRollback(async (probe) => {
    const engineerRole = await createRole(probe, "c_engineer", "Инженер");
    const plannerRole = await createRole(probe, "c_planner", "Планировщик");
    const userId = await createUser(probe, "requires@example.com");

    await constrain(probe, plannerRole, "requires_role:c_engineer");

    await probe.expectReject(
      `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
       values ($1, $2, 'work_class', null, current_date)`,
      [plannerRole, userId],
      "не имеет роли c_engineer",
    );

    // Once the required role is held, the same assignment is accepted.
    await assign(probe, engineerRole, userId);
    await assign(probe, plannerRole, userId);

    const rows = await probe.query<{ n: number }>(
      "select count(*)::int as n from role_assignment where user_id = $1",
      [userId],
    );
    assert.equal(rows[0]?.n, 2);
  });
});

test("max_assignments ограничивает число активных назначений в области", async () => {
  await withRollback(async (probe) => {
    const roleId = await createRole(probe, "c_limited", "Ограниченная роль");
    const first = await createUser(probe, "first@example.com");
    const second = await createUser(probe, "second@example.com");

    await constrain(probe, roleId, "max_assignments:1");

    await assign(probe, roleId, first);

    await probe.expectReject(
      `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
       values ($1, $2, 'work_class', null, current_date)`,
      [roleId, second],
      "нарушает ограничение",
    );
  });
});

test("неизвестная форма выражения отклоняется, а не игнорируется", async () => {
  await withRollback(async (probe) => {
    const roleId = await createRole(probe, "c_unknown", "Роль с ошибкой");
    const userId = await createUser(probe, "unknown@example.com");

    await constrain(probe, roleId, "no_such_form:value");

    await probe.expectReject(
      `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
       values ($1, $2, 'work_class', null, current_date)`,
      [roleId, userId],
      "неизвестную форму",
    );
  });
});
