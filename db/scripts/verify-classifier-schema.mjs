import pg from "../../node_modules/pg/lib/index.js";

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

// 1. Inserting a normative row without an attributed user must be refused.
await check("unattributed insert is refused by the audit trigger", async () => {
  await client.query("RESET app.current_user_id");
  try {
    await client.query(
      "INSERT INTO work_type (code, name) VALUES ('WT-NO-ACTOR', 'Без исполнителя')",
    );
  } catch (error) {
    if (!/app\.current_user_id/.test(error.message)) {
      throw new Error(`refused for the wrong reason: ${error.message}`);
    }
    return;
  }
  throw new Error("insert unexpectedly succeeded");
});

// 2. The path is derived from ids for a root and a child.
await check("classifier path is derived for root and child", async () => {
  const user = await client.query(
    "INSERT INTO app_user (email, password_hash, display_name) VALUES ('probe@example.com', 'x', 'Probe') RETURNING id",
  );
  await client.query("SELECT set_config('app.current_user_id', $1, true)", [
    String(user.rows[0].id),
  ]);

  const root = await client.query(
    "INSERT INTO tor_classifier (code, name, kind) VALUES ('EQ', 'Оборудование', 'class') RETURNING id, path::text",
  );
  const rootId = root.rows[0].id;

  const child = await client.query(
    "INSERT INTO tor_classifier (parent_id, code, name, kind) VALUES ($1, 'COMP', 'Компрессоры', 'group') RETURNING id, path::text",
    [rootId],
  );
  const childPath = child.rows[0].path;

  if (root.rows[0].path !== String(rootId)) {
    throw new Error(`root path expected ${rootId}, got ${root.rows[0].path}`);
  }
  if (childPath !== `${rootId}.${child.rows[0].id}`) {
    throw new Error(`child path expected ${rootId}.${child.rows[0].id}, got ${childPath}`);
  }
});

// 3. Subtree queries work through the ltree path.
await check("subtree query returns the child under its ancestor", async () => {
  const user = await client.query(
    "INSERT INTO app_user (email, password_hash, display_name) VALUES ('probe2@example.com', 'x', 'Probe') RETURNING id",
  );
  await client.query("SELECT set_config('app.current_user_id', $1, true)", [
    String(user.rows[0].id),
  ]);
  const root = await client.query(
    "INSERT INTO tor_classifier (code, name, kind) VALUES ('EQ2', 'Оборудование 2', 'class') RETURNING id, path::text",
  );
  await client.query(
    "INSERT INTO tor_classifier (parent_id, code, name, kind) VALUES ($1, 'C2', 'Компрессоры 2', 'group')",
    [root.rows[0].id],
  );
  const found = await client.query(
    "SELECT count(*)::int AS n FROM tor_classifier WHERE path <@ $1::ltree",
    [root.rows[0].path],
  );
  if (found.rows[0].n !== 2) {
    throw new Error(`expected 2 nodes in subtree, got ${found.rows[0].n}`);
  }
});

// 4. A duplicate work type code must be rejected by the unique constraint.
await check("duplicate work type code is rejected", async () => {
  const user = await client.query(
    "INSERT INTO app_user (email, password_hash, display_name) VALUES ('probe3@example.com', 'x', 'Probe') RETURNING id",
  );
  await client.query("SELECT set_config('app.current_user_id', $1, true)", [
    String(user.rows[0].id),
  ]);
  await client.query("INSERT INTO work_type (code, name) VALUES ('WT-1', 'ТО-1')");
  try {
    await client.query("INSERT INTO work_type (code, name) VALUES ('WT-1', 'ТО-1 снова')");
  } catch (error) {
    if (!/uq_work_type_code/.test(error.message)) {
      throw new Error(`rejected by the wrong constraint: ${error.message}`);
    }
    return;
  }
  throw new Error("duplicate code unexpectedly accepted");
});

// 5. An audit row is written for an attributed insert.
await check("audit row records actor and payload", async () => {
  const user = await client.query(
    "INSERT INTO app_user (email, password_hash, display_name) VALUES ('probe4@example.com', 'x', 'Probe') RETURNING id",
  );
  const actorId = user.rows[0].id;
  await client.query("SELECT set_config('app.current_user_id', $1, true)", [String(actorId)]);
  await client.query("INSERT INTO work_type (code, name) VALUES ('WT-AUD', 'С аудитом')");

  const audit = await client.query(
    "SELECT actor_id, action, entity FROM audit_log WHERE entity = 'work_type' ORDER BY id DESC LIMIT 1",
  );
  const row = audit.rows[0];
  if (!row || row.actor_id !== actorId || row.action !== "insert") {
    throw new Error(`unexpected audit row: ${JSON.stringify(row)}`);
  }
});

console.log(results.join("\n"));
const failures = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failures}/${results.length} checks passed`);
await client.end();
process.exit(failures === 0 ? 0 : 1);
