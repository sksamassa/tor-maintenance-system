import { Kysely, PostgresDialect, sql, type Transaction } from "kysely";
import pg from "pg";

import type { Database } from "@/db/schema";

const { Pool, types } = pg;

// Parse PostgreSQL int8 as a JS number and numeric as a JS number.
// Both stay far below Number.MAX_SAFE_INTEGER at this system's scale, and using
// numbers avoids string/BigInt juggling in every repository and response.
types.setTypeParser(20, (value: string) => Number(value));
types.setTypeParser(1700, (value: string) => Number(value));

// PostgreSQL `date` (OID 1082) carries no time and no zone. node-postgres parses it into a
// JS Date at local midnight, which is not what the column means and which renders as
// "Objects are not valid as a React child" the moment a page prints one. The schema types
// these columns as strings, so return the ISO text the database actually stores.
types.setTypeParser(1082, (value: string) => value);

let pool: pg.Pool | null = null;
let database: Kysely<Database> | null = null;

/**
 * Resolve the connection string.
 *
 * Test mode is detected three ways so that a test run can never silently target the
 * development database: NODE_ENV=test, Vitest's own VITEST flag, or an explicit
 * USE_TEST_DB=true override.
 */
export function resolveConnectionString(): string {
  const isTest =
    process.env.NODE_ENV === "test" ||
    process.env.VITEST === "true" ||
    process.env.USE_TEST_DB === "true";
  const url = isTest ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;

  if (!url) {
    const name = isTest ? "TEST_DATABASE_URL" : "DATABASE_URL";
    throw new Error(`${name} is not set; copy .env.example to .env and fill it in`);
  }
  return url;
}

function getPool(): pg.Pool {
  if (!pool) {
    pool = new Pool({ connectionString: resolveConnectionString(), max: 10 });
  }
  return pool;
}

/** Process-wide Kysely instance. Create lazily so tests can set env first. */
export function getDb(): Kysely<Database> {
  if (!database) {
    database = new Kysely<Database>({
      dialect: new PostgresDialect({ pool: getPool() }),
    });
  }
  return database;
}

/**
 * Run `work` inside a transaction that is attributed to `actorId`.
 *
 * The audit trigger reads `app.current_user_id`, so every mutation of normative data
 * must go through this helper; otherwise the database refuses the write rather than
 * recording an unattributed change.
 */
export async function withActor<T>(
  actorId: number,
  work: (trx: Transaction<Database>) => Promise<T>,
): Promise<T> {
  return getDb()
    .transaction()
    .execute(async (trx) => {
      await sql`select set_config('app.current_user_id', ${String(actorId)}, true)`.execute(trx);
      return work(trx);
    });
}

/** Close the pool; call from test teardown or on process shutdown. */
export async function closeDb(): Promise<void> {
  if (database) {
    await database.destroy();
    database = null;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}
