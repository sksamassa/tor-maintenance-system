#!/usr/bin/env node
/**
 * Verify the database accepts exactly what the constraint API sends.
 *
 * `createParameterConstraintSchema` allows three kinds: range, enum_set, tolerance. If the
 * table's own check constraint disagrees — or if it accepts a shape the application never
 * produces — the mismatch surfaces as a 500 on input a user believed was valid. TypeScript
 * cannot see a PostgreSQL CHECK, so this probe asks the database directly.
 *
 * Run: node --env-file-if-exists=.env db/scripts/verify-constraint-kinds.mjs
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

async function expectOk(sql, params) {
  await client.query(sql, params);
}

async function expectReject(sql, params, fragment) {
  try {
    await client.query(sql, params);
  } catch (error) {
    if (!error.message.includes(fragment)) {
      throw new Error(`отказ по другой причине: ${error.message}`);
    }
    return;
  }
  throw new Error("операция не была отклонена");
}

await client.query("BEGIN");

const def = await client.query("select id from parameter_def order by id limit 1");
if (def.rows.length === 0) {
  console.error("Нет параметров для проверки. Запустите pnpm db:seed.");
  await client.query("ROLLBACK");
  process.exit(1);
}
const parameterDefId = def.rows[0].id;

const insert = `
  insert into parameter_constraint (parameter_def_id, kind, min_value, max_value, enum_values, tolerance)
  values ($1, $2, $3, $4, $5, $6)
`;

await check("вид 'range' принимается с границами", async () => {
  await expectOk(insert, [parameterDefId, "range", 0.1, 0.9, null, null]);
});

await check("вид 'enum_set' принимается с перечнем", async () => {
  await expectOk(insert, [parameterDefId, "enum_set", null, null, ["норма", "износ"], null]);
});

await check("вид 'tolerance' принимается со значением допуска", async () => {
  await expectOk(insert, [parameterDefId, "tolerance", null, null, null, 0.05]);
});

await check("неизвестный вид отклоняется базой", async () => {
  await expectReject(insert, [parameterDefId, "unknown_kind", null, null, null, null], "invalid input value for enum");
});

await client.query("ROLLBACK");
await client.end();

console.log(`\n${passed}/${passed + failed} checks passed`);
process.exit(failed === 0 ? 0 : 1);
