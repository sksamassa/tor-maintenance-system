/**
 * Harness for test suites that run under `node --test`.
 *
 * The project's primary runner is Vitest, but this environment forbids the child-process
 * spawn its bundler performs, so DB-level suites use Node's built-in runner and `pg`
 * directly. Each test runs inside a transaction that is always rolled back, matching
 * tests/helpers/db.ts: no fixture data outlives a test.
 *
 * Run: node --test tests/integration/params/readings.test.ts
 */
import pg from "pg";

// Mirror the parsers registered in src/db/client.ts. Without them the harness would see
// `date` as a JS Date and numeric as a string — a different driver than production, which is
// how the earlier "Objects are not valid as a React child" defect arose in the first place.
pg.types.setTypeParser(20, (value) => Number(value));
pg.types.setTypeParser(1700, (value) => Number(value));
pg.types.setTypeParser(1082, (value) => value);

/** Refuse to run against anything that is not obviously the test database. */
export function connectionString(): string {
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? "";

  if (!url) {
    throw new Error("TEST_DATABASE_URL is not set; copy .env.example to .env");
  }
  if (!url.includes("tor_test")) {
    throw new Error(`Отказ: тесты должны идти против tor_test, получено ${url.replace(/:[^:@]*@/, ":***@")}`);
  }
  return url;
}

export interface Probe {
  /** Run a statement and return its rows. */
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<T[]>;
  /** Expect the statement to be rejected, and that the message mentions `fragment`. */
  expectReject(sql: string, params: unknown[], fragment: string): Promise<void>;
  /** Expect rejection and return the message, so a test can match it precisely. */
  rejectMessage(sql: string, params: unknown[]): Promise<string>;
}

/**
 * Run `fn` inside a transaction that is rolled back afterwards.
 *
 * Savepoints let one assertion be rolled back without discarding the outer transaction, so
 * a rejected statement does not poison the rest of the test.
 */
export async function withRollback<T>(fn: (probe: Probe) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: connectionString() });
  await client.connect();

  const probe: Probe = {
    async query(sql, params = []) {
      const result = await client.query(sql, params);
      return result.rows as never[];
    },
    async expectReject(sql, params, fragment) {
      await client.query("SAVEPOINT expected_reject");
      try {
        await client.query(sql, params);
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT expected_reject");
        const message = error instanceof Error ? error.message : String(error);
        if (!message.includes(fragment)) {
          throw new Error(`Отказ по другой причине: ${message}`);
        }
        return;
      }
      await client.query("ROLLBACK TO SAVEPOINT expected_reject");
      throw new Error("Ожидался отказ, но операция прошла");
    },
    async rejectMessage(sql, params) {
      await client.query("SAVEPOINT expected_reject");
      try {
        await client.query(sql, params);
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT expected_reject");
        return error instanceof Error ? error.message : String(error);
      }
      await client.query("ROLLBACK TO SAVEPOINT expected_reject");
      throw new Error("Ожидался отказ, но операция прошла");
    },
  };

  try {
    await client.query("BEGIN");

    // The audit triggers refuse unattributed normative writes, so every test transaction
    // carries an actor. The user row is created inside this transaction and disappears with
    // the rollback, exactly like the rest of the fixture.
    const actor = await client.query(
      `insert into app_user (email, password_hash, display_name)
       values ($1, 'test-hash-not-used', $2) returning id`,
      [`test-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`, "Тестовый пользователь"],
    );
    await client.query("select set_config('app.current_user_id', $1, true)", [
      String(actor.rows[0].id),
    ]);

    return await fn(probe);
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  }
}
/**
 * Create (or reuse) a model-level classifier for fixtures.
 *
 * The test database starts empty, and a parameter definition requires a model, which
 * requires a group, which requires a class. Building that chain once per test keeps each
 * test independent of the seed data.
 */
export async function ensureModelClassifier(probe: Probe, suffix: string): Promise<number> {
  const existing = await probe.query<{ id: string }>(
    "select id from tor_classifier where code = $1 and parent_id is not null order by id limit 1",
    [`test_model_${suffix}`],
  );
  if (existing[0]) {
    return Number(existing[0].id);
  }

  const root = await insertClassifier(probe, null, `test_class_${suffix}`, "Тестовый класс", "class", `test_class_${suffix}`);
  const group = await insertClassifier(
    probe,
    root,
    `test_group_${suffix}`,
    "Тестовая группа",
    "group",
    `test_class_${suffix}.test_group_${suffix}`,
  );
  const model = await insertClassifier(
    probe,
    group,
    `test_model_${suffix}`,
    "Тестовая модель",
    "model",
    `test_class_${suffix}.test_group_${suffix}.test_model_${suffix}`,
  );

  return model;
}

/** Insert one classifier level and return its id. */
async function insertClassifier(
  probe: Probe,
  parentId: number | null,
  code: string,
  name: string,
  kind: "class" | "group" | "model",
  path: string,
): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    `insert into tor_classifier (parent_id, code, name, kind, path)
     values ($1, $2::text, $3, $4, cast($5::text as ltree))
     returning id`,
    [parentId, code, name, kind, path],
  );
  const row = rows[0];
  if (!row) {
    throw new Error("не удалось создать классификатор");
  }
  return Number(row.id);
}
/** Create an equipment instance of `modelId`, identified by serial number. */
export async function ensureInstance(
  probe: Probe,
  modelId: number,
  suffix: string,
): Promise<number> {
  const rows = await probe.query<{ id: string }>(
    `insert into equipment_instance (classifier_id, identification_type, serial_number)
     values ($1, 'identified', $2) returning id`,
    [modelId, `SN-TEST-${suffix}`],
  );
  const instance = rows[0];
  if (!instance) {
    throw new Error("не удалось создать экземпляр");
  }
  return Number(instance.id);
}
