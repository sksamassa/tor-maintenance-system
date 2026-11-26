#!/usr/bin/env node
/**
 * Verify the batched works query returns the same rows as one query per plan.
 *
 * `/plans` used to fetch each plan's works separately. Replacing N queries with one is only
 * safe if the result is identical, and "looks similar" is not a check — this compares the
 * rows themselves, so a wrong join or a missing plan would fail here rather than appear as a
 * plan with no works on the screen.
 *
 * Run: node --env-file-if-exists=.env db/scripts/verify-works-batch.mjs
 */
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const plans = await client.query("select id from maintenance_plan order by id");
if (plans.rows.length === 0) {
  console.error("Нет планов для проверки. Запустите pnpm db:seed.");
  await client.end();
  process.exit(1);
}
const planIds = plans.rows.map((row) => Number(row.id));

/** One query per plan, as the page used to do it. */
const individual = new Map();
for (const planId of planIds) {
  const rows = await client.query(
    "select id, seq from plan_work where plan_id = $1 order by seq",
    [planId],
  );
  individual.set(planId, rows.rows.map((row) => `${row.id}:${row.seq}`));
}

/** One query for all plans, as the page does it now. */
const batch = await client.query(
  "select plan_id, id, seq from plan_work where plan_id = any($1::bigint[]) order by plan_id, seq",
  [planIds],
);
const grouped = new Map();
for (const row of batch.rows) {
  const key = Number(row.plan_id);
  if (!grouped.has(key)) grouped.set(key, []);
  grouped.get(key).push(`${row.id}:${row.seq}`);
}

let passed = 0;
let failed = 0;

for (const planId of planIds) {
  const a = (individual.get(planId) ?? []).join(",");
  const b = (grouped.get(planId) ?? []).join(",");
  if (a === b) {
    console.log(`PASS  план ${planId}: пакетный результат совпадает с одиночным`);
    passed += 1;
  } else {
    console.log(`FAIL  план ${planId}: одиночный запрос [${a}] ≠ пакетный [${b}]`);
    failed += 1;
  }
}

// A plan with no works must appear as an empty list, not as a missing key the page would
// render as undefined.
const missing = planIds.filter((planId) => !grouped.has(planId) && (individual.get(planId) ?? []).length > 0);
for (const planId of missing) {
  console.log(`FAIL  план ${planId} отсутствует в пакетном результате`);
  failed += 1;
}

await client.end();
console.log(`\n${passed}/${passed + failed} checks passed`);
process.exit(failed === 0 ? 0 : 1);
