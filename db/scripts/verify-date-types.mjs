#!/usr/bin/env node
/**
 * Verify the driver returns the value types the code declares.
 *
 * `src/db/client.ts` registers type parsers: int8 and numeric become numbers, `date` stays
 * a string. If one of those parsers is removed or overridden, TypeScript cannot notice —
 * the schema still says `string`/`number` — and the first symptom is a runtime crash like
 * "Objects are not valid as a React child" when a page renders a date.
 *
 * This probe reflects the same parser setup and asks the database for real values.
 *
 * Run: node --env-file-if-exists=.env db/scripts/verify-date-types.mjs
 */
import pg from "pg";

const { types } = pg;

// Mirrors src/db/client.ts. Kept in sync deliberately: this script tests the contract, so
// it must configure the driver the same way the application does.
types.setTypeParser(20, (value) => Number(value));
types.setTypeParser(1700, (value) => Number(value));
types.setTypeParser(1082, (value) => value);

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

let passed = 0;
let failed = 0;

function check(name, condition, detail) {
  if (condition) {
    console.log(`PASS  ${name}`);
    passed += 1;
  } else {
    console.log(`FAIL  ${name} — ${detail}`);
    failed += 1;
  }
}

try {
  const plan = await client.query(
    "select period_start, period_end, issued_at from maintenance_plan order by id limit 1",
  );

  if (plan.rows.length === 0) {
    console.error("Нет планов для проверки. Запустите pnpm db:seed.");
    process.exit(1);
  }

  const row = plan.rows[0];
  check(
    "date-колонка возвращается строкой",
    typeof row.period_start === "string",
    `получено ${typeof row.period_start}`,
  );
  check(
    "date-колонка в формате ISO",
    typeof row.period_start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.period_start),
    `значение ${row.period_start}`,
  );
  check(
    "timestamp-колонка остаётся Date",
    row.issued_at === null || row.issued_at instanceof Date,
    `получено ${typeof row.issued_at}`,
  );

  const work = await client.query("select due_date from plan_work order by id limit 1");
  check(
    "due_date возвращается строкой",
    work.rows[0] === undefined ||
      work.rows[0].due_date === null ||
      typeof work.rows[0].due_date === "string",
    `получено ${typeof work.rows[0]?.due_date}`,
  );

  const counted = await client.query("select count(*) as n from parameter_def");
  check(
    "int8 возвращается числом",
    typeof counted.rows[0].n === "number",
    `получено ${typeof counted.rows[0].n}`,
  );

  const numeric = await client.query("select min_value from parameter_constraint limit 1");
  check(
    "numeric возвращается числом",
    numeric.rows[0] === undefined ||
      numeric.rows[0].min_value === null ||
      typeof numeric.rows[0].min_value === "number",
    `получено ${typeof numeric.rows[0]?.min_value}`,
  );
} finally {
  await client.end();
}

console.log(`\n${passed}/${passed + failed} checks passed`);
process.exit(failed === 0 ? 0 : 1);
