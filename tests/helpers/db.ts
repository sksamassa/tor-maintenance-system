import { hash } from "@node-rs/argon2";
import type { Transaction } from "kysely";
import { sql } from "kysely";

import { getDb } from "@/db/client";
import type { Database } from "@/db/schema";

/**
 * Integration-test harness.
 *
 * Tests run against a REAL PostgreSQL database (constitution, Principle V) — the
 * dedicated `tor_test` instance, never a mock. Each test body runs inside a
 * transaction that is rolled back afterwards, so runs are deterministic and repeatable
 * without truncating tables between files.
 */

/** Refuse to run against anything that is not obviously the test database. */
export function assertTestDatabase(): void {
  const url = process.env.TEST_DATABASE_URL ?? "";

  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Copy .env.example to .env and point it at tor_test.",
    );
  }

  if (!url.includes("tor_test")) {
    throw new Error(
      "Refusing to run integration tests: TEST_DATABASE_URL must target the tor_test database.",
    );
  }
}

/**
 * Run `fn` inside a transaction that is always rolled back.
 *
 * Use this for every integration test so no fixture data outlives the test.
 */
export async function withRollback<T>(
  fn: (trx: Transaction<Database>) => Promise<T>,
): Promise<T> {
  assertTestDatabase();

  const trx = await getDb().startTransaction().execute();
  try {
    return await fn(trx);
  } finally {
    await trx.rollback().execute();
  }
}

export interface TestUser {
  id: number;
  email: string;
  password: string;
}

/** Insert a user with an Argon2id password hash and return the plaintext for login tests. */
export async function createTestUser(
  options: { email?: string; password?: string; displayName?: string } = {},
): Promise<TestUser> {
  const email = options.email ?? `test-${Date.now()}@example.com`;
  const password = options.password ?? "correct horse battery staple";
  const displayName = options.displayName ?? "Тестовый пользователь";
  const passwordHash = await hash(password);

  const row = await getDb()
    .insertInto("app_user")
    .values({ email, password_hash: passwordHash, display_name: displayName })
    .returning(["id", "email"])
    .executeTakeFirstOrThrow();

  return { id: row.id, email: row.email, password };
}

/** Count audit rows for an entity, for asserting that a mutation was recorded. */
export async function countAuditRows(entity: string): Promise<number> {
  const result = await sql<{ count: string }>`
    select count(*)::text as count from audit_log where entity = ${entity}
  `.execute(getDb());

  return Number(result.rows[0]?.count ?? "0");
}
