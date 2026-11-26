import pg from "pg";

/**
 * Verification for the plan-freeze invariant (FR-010, SC-004).
 *
 * Proves that issuing a plan copies the resolved normative works, and that a later
 * change to the normative base leaves the issued plan byte-identical. Runs in a single
 * transaction that is rolled back, so the database is untouched.
 *
 * Run: node --env-file-if-exists=.env db/scripts/verify-plan-freeze.mjs
 */
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const results = [];
const check = async (name, fn) => {
  try {
    await client.query("SAVEPOINT sp");
    await fn();
    results.push(`PASS  ${name}`);
    await client.query("RELEASE SAVEPOINT sp");
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT sp");
    results.push(`FAIL  ${name} -> ${error.message}`);
  }
};

/**
 * Assert that a statement is rejected for the expected reason.
 *
 * A rejected statement aborts the surrounding transaction, so the savepoint is rolled
 * back here; without that, every later command in the check would fail with
 * "current transaction is aborted" and mask the real result.
 */
async function expectReject(sql, params, pattern) {
  try {
    await client.query(sql, params);
  } catch (error) {
    if (!new RegExp(pattern).test(error.message)) {
      throw new Error(`rejected for the wrong reason: ${error.message}`);
    }
    await client.query("ROLLBACK TO SAVEPOINT sp");
    return;
  }
  throw new Error("statement unexpectedly succeeded");
}

/** Snapshot of the plan's works, in a stable textual form for comparison. */
async function planFingerprint(planId) {
  const rows = await client.query(
    `select seq, work_type_id, due_date::text as due_date, due_interval_days,
            required_resources::text as resources
       from plan_work where plan_id = $1 order by seq`,
    [planId],
  );
  return JSON.stringify(rows.rows);
}

await client.query("BEGIN");
await client.query("SELECT set_config('app.current_user_id', (select id from app_user order by id limit 1)::text, true)");

const model = await client.query("select id from tor_classifier where code = 'KV-50'");
if (!model.rows[0]) {
  console.error("Seed data missing; run `pnpm db:seed` first.");
  await client.end();
  process.exit(1);
}
const modelId = model.rows[0].id;

const instance = await client.query(
  `insert into equipment_instance (classifier_id, identification_type, serial_number)
   values ($1, 'identified', $2) returning id`,
  [modelId, `PROBE-${Date.now()}`],
);
const instanceId = instance.rows[0].id;

const plan = await client.query(
  `insert into maintenance_plan (instance_id, period_start, period_end)
   values ($1, '2027-01-01', '2027-03-31') returning id`,
  [instanceId],
);
const planId = plan.rows[0].id;

await check("draft plan has no works before issue", async () => {
  const rows = await client.query("select count(*)::int as n from plan_work where plan_id = $1", [planId]);
  if (rows.rows[0].n !== 0) {
    throw new Error(`expected 0 works, got ${rows.rows[0].n}`);
  }
});

await check("issuing resolves model and component scope works", async () => {
  await client.query("select issue_plan($1)", [planId]);
  const rows = await client.query("select count(*)::int as n from plan_work where plan_id = $1", [planId]);
  if (rows.rows[0].n !== 7) {
    throw new Error(`expected 7 works (5 model + 2 component), got ${rows.rows[0].n}`);
  }
});

await check("issued plan records snapshot, timestamp and author", async () => {
  const row = await client.query(
    "select state, issued_at, issued_by, jsonb_array_length(normative_snapshot) as snap from maintenance_plan where id = $1",
    [planId],
  );
  const p = row.rows[0];
  if (p.state !== "issued" || !p.issued_at || p.issued_by === null || p.snap !== 7) {
    throw new Error(`unexpected plan state: ${JSON.stringify(p)}`);
  }
});

await check("issued plan is unchanged after a normative edit", async () => {
  const before = await planFingerprint(planId);

  // Change the normative base in two ways that must NOT leak into the issued plan.
  await client.query(
    `update template_work set interval_days = 30
      where template_id = (select id from maintenance_template where name = 'ТО-1 компрессора')
        and seq = 1`,
  );
  await client.query(
    `insert into template_work (template_id, work_type_id, seq, interval_days)
     values ((select id from maintenance_template where name = 'ТО-1 компрессора'),
             (select id from work_type where code = 'WT-DRAIN'), 6, 30)`,
  );

  const after = await planFingerprint(planId);
  if (before !== after) {
    throw new Error("issued plan changed after a normative edit");
  }
});

await check("adding a work to an issued plan is refused", async () => {
  await expectReject(
    `insert into plan_work (plan_id, work_type_id, seq) values ($1, (select id from work_type limit 1), 99)`,
    [planId],
    "Состав выпущенного или закрытого плана изменять нельзя",
  );
});

await check("removing a work from an issued plan is refused", async () => {
  await expectReject(
    "delete from plan_work where plan_id = $1 and seq = 1",
    [planId],
    "Состав выпущенного или закрытого плана изменять нельзя",
  );
});

await check("issuing the same plan twice is refused", async () => {
  await expectReject("select issue_plan($1)", [planId], "уже выпущен");
});

await check("deviation without a reason is refused", async () => {
  await expectReject(
    "update plan_work set status = 'deferred' where plan_id = $1 and seq = 1",
    [planId],
    "ck_plan_work_deviation_reason",
  );
});

await check("recording execution with a deviation reason is allowed", async () => {
  await client.query(
    "update plan_work set status = 'deferred', deviation_reason = 'Ожидание поставки масла' where plan_id = $1 and seq = 1",
    [planId],
  );
  const rows = await client.query(
    "select status, deviation_reason from plan_work where plan_id = $1 and seq = 1",
    [planId],
  );
  if (rows.rows[0].status !== "deferred" || !rows.rows[0].deviation_reason) {
    throw new Error("deviation was not recorded");
  }
});

await check("emergency work may still be added to an issued plan", async () => {
  await client.query(
    `insert into plan_work (plan_id, work_type_id, seq, status, created_outside_template, deviation_reason)
     values ($1, (select id from work_type where code = 'WT-DRAIN'), 90, 'emergency', true, 'Течь уплотнения')`,
    [planId],
  );
  const rows = await client.query(
    "select status, created_outside_template from plan_work where plan_id = $1 and seq = 90",
    [planId],
  );
  if (rows.rows[0]?.status !== "emergency" || rows.rows[0]?.created_outside_template !== true) {
    throw new Error("emergency work was not recorded as such");
  }
});

await client.query("ROLLBACK");
console.log(results.join("\n"));
const failures = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failures}/${results.length} checks passed`);
await client.end();
process.exit(failures === 0 ? 0 : 1);
