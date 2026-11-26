import { verify } from "@node-rs/argon2";
import pg from "pg";

/**
 * Remove the stale pre-demo account and verify every documented login.
 *
 * The very first seed created methodologist@example.com with a different password,
 * which made the documented credential fail confusingly. Its audit rows are moved to
 * the current methodologist, then the account is deleted, so only the five documented
 * accounts remain.
 *
 * Run: node --env-file-if-exists=.env db/scripts/cleanup-stale-user.mjs
 */
const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? "tor-demo-password";
const STALE = "methodologist@example.com";
const KEEPER = "methodologist@tor.example";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const stale = await client.query("select id from app_user where email = $1", [STALE]);
const keeper = await client.query("select id from app_user where email = $1", [KEEPER]);

if (stale.rows[0] && keeper.rows[0]) {
  const staleId = stale.rows[0].id;
  const keeperId = keeper.rows[0].id;

  await client.query("begin");
  const moved = await client.query(
    "update audit_log set actor_id = $2 where actor_id = $1",
    [staleId, keeperId],
  );
  await client.query("delete from role_assignment where user_id = $1", [staleId]);
  await client.query("delete from app_user where id = $1", [staleId]);
  await client.query("commit");

  console.log(`removed ${STALE} (moved ${moved.rowCount} audit rows to ${KEEPER})`);
} else {
  console.log(`nothing to clean up (stale=${Boolean(stale.rows[0])}, keeper=${Boolean(keeper.rows[0])})`);
}

// Prove each documented login actually works, using the same verification the app does.
const accounts = [
  "methodologist@tor.example",
  "planner@tor.example",
  "engineer@tor.example",
  "admin@tor.example",
  "executor@tor.example",
];

console.log("\nlogin check:");
let failures = 0;
for (const email of accounts) {
  const row = await client.query(
    "select password_hash, is_active from app_user where email = $1",
    [email],
  );
  if (!row.rows[0]) {
    console.log(`  FAIL ${email} -> account missing`);
    failures += 1;
    continue;
  }
  const ok = await verify(row.rows[0].password_hash, DEMO_PASSWORD);
  const active = row.rows[0].is_active;
  console.log(`  ${ok && active ? "PASS" : "FAIL"} ${email}${active ? "" : " (inactive)"}`);
  if (!ok || !active) failures += 1;
}

const remaining = await client.query("select email from app_user order by email");
console.log(`\naccounts now: ${remaining.rows.map((r) => r.email).join(", ")}`);
await client.end();
process.exit(failures === 0 ? 0 : 1);
