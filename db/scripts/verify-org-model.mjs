#!/usr/bin/env node
/**
 * Verify the organization model: role constraints and the assignment validator.
 *
 * Checks T073/FR-023/SC-005. Each check runs in a savepoint that is rolled back, so the
 * database is left unchanged and the script can run repeatedly.
 *
 * Run: node --env-file-if-exists=.env db/scripts/verify-org-model.mjs
 */
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

let passed = 0;
let failed = 0;

async function check(name, fn) {
  await client.query("SAVEPOINT sp");
  try {
    await fn();
    await client.query("ROLLBACK TO SAVEPOINT sp");
    console.log(`PASS  ${name}`);
    passed += 1;
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT sp");
    console.log(`FAIL  ${name}\n        ${error.message}`);
    failed += 1;
  }
}

/** Assert that a statement is refused, and that the message names the expected cause. */
async function expectReject(sql, params, expectedFragment) {
  try {
    await client.query(sql, params);
  } catch (error) {
    if (!error.message.includes(expectedFragment)) {
      throw new Error(`отказ по другой причине: ${error.message}`);
    }
    return;
  }
  throw new Error("операция не была отклонена");
}

async function assertOk(sql, params) {
  await client.query(sql, params);
}

await client.query("BEGIN");

const ctx = await client.query(`
  select
    (select id from app_user where email = 'methodologist@tor.example') as user_a,
    (select id from app_user where email = 'engineer@tor.example') as user_b,
    (select id from role where code = 'methodologist') as role_method,
    (select id from role where code = 'engineer') as role_eng,
    (select id from role where code = 'executor') as role_exec
`);

const { user_a, user_b, role_method, role_eng, role_exec } = ctx.rows[0];

if (!user_a || !user_b || !role_method || !role_eng || !role_exec) {
  console.error("Не найдены демонстрационные учётные записи и роли. Запустите pnpm db:seed.");
  process.exit(1);
}

// Start from a clean slate inside the transaction.
await client.query("DELETE FROM role_assignment WHERE user_id IN ($1, $2)", [user_a, user_b]);
await client.query("DELETE FROM role_constraint");

const insertAssignment = `
  insert into role_assignment (role_id, user_id, scope_kind, scope_id, valid_from)
  values ($1, $2, 'work_class', 100, current_date)
`;

await check("корректное назначение принимается", async () => {
  await assertOk(insertAssignment, [role_eng, user_a]);
});

await check("ограничение max_assignments отклоняет второе назначение роли", async () => {
  await client.query(
    `insert into role_constraint (role_id, scope_kind, scope_id, expression)
     values ($1, 'work_class', 100, 'max_assignments:1')`,
    [role_eng],
  );
  await assertOk(insertAssignment, [role_eng, user_a]);
  await expectReject(insertAssignment, [role_eng, user_b], "max_assignments:1");
});

await check("ограничение requires_role требует наличие другой роли", async () => {
  await client.query(
    `insert into role_constraint (role_id, scope_kind, scope_id, expression)
     values ($1, 'work_class', 100, 'requires_role:executor')`,
    [role_method],
  );
  await expectReject(insertAssignment, [role_method, user_a], "requires_role:executor");
});

await check("ограничение requires_role пропускает назначение при наличии роли", async () => {
  await client.query(
    `insert into role_constraint (role_id, scope_kind, scope_id, expression)
     values ($1, 'work_class', 100, 'requires_role:executor')`,
    [role_method],
  );
  await assertOk(insertAssignment, [role_exec, user_a]);
  await assertOk(insertAssignment, [role_method, user_a]);
});

await check("ограничение forbid_role отклоняет совмещение ролей", async () => {
  await client.query(
    `insert into role_constraint (role_id, scope_kind, scope_id, expression)
     values ($1, 'work_class', 100, 'forbid_role:methodologist')`,
    [role_eng],
  );
  await assertOk(insertAssignment, [role_method, user_a]);
  await expectReject(insertAssignment, [role_eng, user_a], "forbid_role:methodologist");
});

await check("неизвестная форма выражения отклоняется, а не игнорируется", async () => {
  await client.query(
    `insert into role_constraint (role_id, scope_kind, scope_id, expression)
     values ($1, 'work_class', 100, 'some_future_dsl:1')`,
    [role_eng],
  );
  await expectReject(insertAssignment, [role_eng, user_a], "неизвестную форму выражения");
});

await check("состав ролей варианта организации не дублируется", async () => {
  const variant = await client.query(
    `insert into org_variant (code, name) values ('probe', 'Проверка') returning id`,
  );
  const id = variant.rows[0].id;
  await assertOk(
    `insert into org_variant_role (org_variant_id, role_id) values ($1, $2)`,
    [id, role_eng],
  );
  await expectReject(
    `insert into org_variant_role (org_variant_id, role_id) values ($1, $2)`,
    [id, role_eng],
    "uq_org_variant_role",
  );
});

await check("ограничение удаляется вместе с ролью", async () => {
  const temp = await client.query(
    `insert into role (code, name) values ('probe_role', 'Проверочная роль') returning id`,
  );
  const id = temp.rows[0].id;
  await client.query(
    `insert into role_constraint (role_id, scope_kind, scope_id, expression)
     values ($1, 'work_class', null, 'max_assignments:1')`,
    [id],
  );
  await client.query("DELETE FROM role WHERE id = $1", [id]);
  const left = await client.query(
    "select count(*)::int as n from role_constraint where role_id = $1",
    [id],
  );
  if (left.rows[0].n !== 0) {
    throw new Error(`осталось ограничений: ${left.rows[0].n}`);
  }
});

await client.query("ROLLBACK");
await client.end();

console.log(`\n${passed}/${passed + failed} checks passed`);
process.exit(failed === 0 ? 0 : 1);
