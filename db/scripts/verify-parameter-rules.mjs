import pg from "pg";

/**
 * Verification for parameter constraint evaluation (FR-011, FR-012, FR-013, DR-006).
 *
 * Everything runs inside one rolled-back transaction.
 * Run: node --env-file-if-exists=.env db/scripts/verify-parameter-rules.mjs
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

await client.query("BEGIN");
await client.query(
  "SELECT set_config('app.current_user_id', (select id from app_user order by id limit 1)::text, true)",
);

const model = await client.query("select id from tor_classifier where code = 'KV-50'");
if (!model.rows[0]) {
  console.error("seed data missing; run `pnpm db:seed` first");
  await client.end();
  process.exit(1);
}
const modelId = model.rows[0].id;

const instance = await client.query(
  `insert into equipment_instance (classifier_id, identification_type, serial_number)
   values ($1, 'identified', $2) returning id`,
  [modelId, `PARAM-${Date.now()}`],
);
const instanceId = instance.rows[0].id;

const pressure = await client.query(
  `insert into parameter_def (classifier_id, code, name, unit, value_type)
   values ($1, 'P-OUT-PROBE', 'Давление на выходе', 'МПа', 'numeric') returning id`,
  [modelId],
);
const pressureId = pressure.rows[0].id;

const seal = await client.query(
  `insert into parameter_def (classifier_id, code, name, value_type)
   values ($1, 'SEAL-PROBE', 'Состояние торцевого уплотнения', 'enum') returning id`,
  [modelId],
);
const sealId = seal.rows[0].id;

await client.query(
  `insert into parameter_constraint (parameter_def_id, kind, min_value, max_value)
   values ($1, 'range', 0.2, 0.8)`,
  [pressureId],
);
await client.query(
  `insert into parameter_constraint (parameter_def_id, kind, enum_values)
   values ($1, 'enum_set', array['норма','износ','течь'])`,
  [sealId],
);

const reading = (defId, value, column = "value_num") =>
  client.query(
    `insert into parameter_reading (instance_id, parameter_def_id, ${column}, measured_at, source)
     values ($1, $2, $3, '2027-02-01T09:00:00+03', 'manual')
     returning in_tolerance, violation_reason`,
    [instanceId, defId, value],
  );

await check("value inside the range is accepted and tolerated", async () => {
  const r = await reading(pressureId, 0.6);
  if (r.rows[0].in_tolerance !== true || r.rows[0].violation_reason !== null) {
    throw new Error(`unexpected: ${JSON.stringify(r.rows[0])}`);
  }
});

await check("value above the range is stored but flagged out of tolerance", async () => {
  const r = await reading(pressureId, 1.2);
  if (r.rows[0].in_tolerance !== false || !r.rows[0].violation_reason) {
    throw new Error(`not flagged: ${JSON.stringify(r.rows[0])}`);
  }
});

await check("value below the range is flagged", async () => {
  const r = await reading(pressureId, 0.1);
  if (r.rows[0].in_tolerance !== false) {
    throw new Error(`not flagged: ${JSON.stringify(r.rows[0])}`);
  }
});

await check("value outside the enumeration is refused", async () => {
  await expectReject(
    `insert into parameter_reading (instance_id, parameter_def_id, value_text, measured_at)
     values ($1, $2, 'разрушено', now())`,
    [instanceId, sealId],
    "не входит в перечень допустимых",
  );
});

await check("value inside the enumeration is accepted", async () => {
  const r = await reading(sealId, "износ", "value_text");
  if (r.rows[0].in_tolerance !== true) {
    throw new Error(`unexpected: ${JSON.stringify(r.rows[0])}`);
  }
});

await check("a reading with two value columns is refused", async () => {
  await expectReject(
    `insert into parameter_reading (instance_id, parameter_def_id, value_num, value_text, measured_at)
     values ($1, $2, 0.5, 'норма', now())`,
    [instanceId, sealId],
    "ck_parameter_reading_single_value",
  );
});

await check("a numeric parameter without a unit is refused", async () => {
  await expectReject(
    `insert into parameter_def (classifier_id, code, name, value_type)
     values ($1, 'NO-UNIT', 'Без единицы', 'numeric')`,
    [modelId],
    "ck_parameter_def_unit_required",
  );
});

await check("a malformed range constraint is refused", async () => {
  await expectReject(
    `insert into parameter_constraint (parameter_def_id, kind, min_value, max_value)
     values ($1, 'range', 5, 1)`,
    [pressureId],
    "ck_parameter_constraint_shape",
  );
});

await client.query("ROLLBACK");
console.log(results.join("\n"));
const failures = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failures}/${results.length} checks passed`);
await client.end();
process.exit(failures === 0 ? 0 : 1);
