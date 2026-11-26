/**
 * Integration tests for the assignment validator (T070, SC-005).
 *
 * SC-005 requires that a rejected assignment leaves no trace: the trigger must abort the
 * statement, not insert and then correct. These tests assert both halves — the typed error
 * message, and the row count afterwards.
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

async function countAssignments(probe: Probe, roleId: number): Promise<number> {
  const rows = await probe.query<{ n: number }>(
    "select count(*)::int as n from role_assignment where role_id = $1",
    [roleId],
  );
  return rows[0]?.n ?? 0;
}

test("нарушающее назначение отклоняется и не создаёт строку", async () => {
  await withRollback(async (probe) => {
    const roleId = await createRole(probe, "i_forbidden", "Роль под запретом");
    const adminRole = await createRole(probe, "i_admin", "Администратор");
    const userId = await createUser(probe, "sc005@example.com");

    await probe.query(
      `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
       values ($1, $2, 'work_class', null, current_date)`,
      [adminRole, userId],
    );
    await probe.query(
      `insert into role_constraint (role_id, scope_kind, scope_id, expression)
       values ($1, 'work_class', null, 'forbid_role:i_admin')`,
      [roleId],
    );

    await probe.expectReject(
      `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
       values ($1, $2, 'work_class', null, current_date)`,
      [roleId, userId],
      "нарушает ограничение",
    );

    assert.equal(await countAssignments(probe, roleId), 0, "отклонённое назначение оставило строку");
  });
});

test("допустимое назначение создаёт ровно одну строку", async () => {
  await withRollback(async (probe) => {
    const roleId = await createRole(probe, "i_allowed", "Разрешённая роль");
    const userId = await createUser(probe, "allowed@example.com");

    await probe.query(
      `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
       values ($1, $2, 'work_class', null, current_date)`,
      [roleId, userId],
    );

    assert.equal(await countAssignments(probe, roleId), 1);
  });
});

test("повторное назначение той же роли и области отклоняется уникальностью", async () => {
  await withRollback(async (probe) => {
    const roleId = await createRole(probe, "i_unique", "Уникальная роль");
    const userId = await createUser(probe, "unique@example.com");

    const insert = `insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
                    values ($1, $2, 'work_class', null, current_date)`;
    await probe.query(insert, [roleId, userId]);

    await probe.expectReject(insert, [roleId, userId], "uq_role_assignment");
    assert.equal(await countAssignments(probe, roleId), 1);
  });
});
