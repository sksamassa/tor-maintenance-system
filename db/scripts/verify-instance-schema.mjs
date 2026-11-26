import pg from "pg";

/**
 * Verification for the equipment_instance constraints.
 *
 * Each check runs in its own rolled-back transaction, so the database is untouched.
 * Run: node --env-file-if-exists=.env db/scripts/verify-instance-schema.mjs
 */
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const results = [];

async function check(name, fn) {
  try {
    await client.query("BEGIN");
    await fn();
    results.push(`PASS  ${name}`);
  } catch (error) {
    results.push(`FAIL  ${name} -> ${error.message}`);
  } finally {
    await client.query("ROLLBACK");
  }
}

/** Assert that a statement is rejected for the expected reason. */
async function expectReject(sql, params, pattern) {
  try {
    await client.query(sql, params);
  } catch (error) {
    if (!new RegExp(pattern).test(error.message)) {
      throw new Error(`rejected for the wrong reason: ${error.message}`);
    }
    return;
  }
  throw new Error("statement unexpectedly succeeded");
}

/** Insert an attributed user and return its id (instances are not audited, but keep parity). */
async function probeUser(email) {
  const rows = await client.query(
    "INSERT INTO app_user (email, password_hash, display_name) VALUES ($1, 'x', 'Probe') RETURNING id",
    [email],
  );
  return rows.rows[0].id;
}

await check("instance cannot reference a group node", async () => {
  await probeUser("inst1@example.com");
  await client.query("SELECT set_config('app.current_user_id', '1', true)");
  const model = await client.query(
    "select id from tor_classifier where code = 'KV-50' limit 1",
  );
  const group = await client.query(
    "select id from tor_classifier where code = 'EQ-COMP' limit 1",
  );
  if (!model.rows[0] || !group.rows[0]) {
    throw new Error("seed data missing; run pnpm db:seed first");
  }

  await expectReject(
    "insert into equipment_instance (classifier_id, identification_type, serial_number) values ($1, 'identified', 'X-1')",
    [group.rows[0].id],
    "модель или артикул",
  );
});

await check("identified instance requires a serial number", async () => {
  const model = await client.query("select id from tor_classifier where code = 'KV-50' limit 1");
  await expectReject(
    "insert into equipment_instance (classifier_id, identification_type) values ($1, 'identified')",
    [model.rows[0].id],
    "uq_equipment_instance_serial_per_model|ck_equipment_instance_identified_has_serial",
  );
});

await check("batch member requires a batch reference", async () => {
  const model = await client.query("select id from tor_classifier where code = 'KV-50' limit 1");
  await expectReject(
    "insert into equipment_instance (classifier_id, identification_type) values ($1, 'batch_member')",
    [model.rows[0].id],
    "ck_equipment_instance_batch_has_ref",
  );
});

await check("serial numbers are unique per model", async () => {
  const model = await client.query("select id from tor_classifier where code = 'KV-50' limit 1");
  await client.query(
    "insert into equipment_instance (classifier_id, identification_type, serial_number) values ($1, 'identified', 'PROBE-SERIAL-UNIQUE')",
    [model.rows[0].id],
  );
  await expectReject(
    "insert into equipment_instance (classifier_id, identification_type, serial_number) values ($1, 'identified', 'PROBE-SERIAL-UNIQUE')",
    [model.rows[0].id],
    "uq_equipment_instance_serial_per_model",
  );
});

await check("retired status requires a retirement date", async () => {
  const model = await client.query("select id from tor_classifier where code = 'KV-50' limit 1");
  await expectReject(
    "insert into equipment_instance (classifier_id, identification_type, serial_number, status) values ($1, 'identified', 'R-1', 'retired')",
    [model.rows[0].id],
    "ck_equipment_instance_retired_at",
  );
});

console.log(results.join("\n"));
const failures = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failures}/${results.length} checks passed`);
await client.end();
process.exit(failures === 0 ? 0 : 1);
