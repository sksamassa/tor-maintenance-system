#!/usr/bin/env node
/**
 * Verify the TypeScript enums match the PostgreSQL enums.
 *
 * This is the exact boundary that produced two real defects: `text` where the database said
 * `enum`, and `import` where it said `imported`. TypeScript cannot see a PostgreSQL enum,
 * and PostgreSQL cannot see a Zod schema, so only a comparison across the boundary knows
 * whether the two agree.
 *
 * Run: node --env-file-if-exists=.env db/scripts/verify-enum-alignment.mjs
 */
import { readFileSync } from "node:fs";
import pg from "pg";

/** Each pair: the Zod enum in code, and the PostgreSQL type it must match. */
const PAIRS = [
  { file: "src/domain/params/schemas.ts", schema: "valueTypeSchema", dbEnum: "parameter_value_type" },
  { file: "src/domain/params/schemas.ts", schema: "constraintKindSchema", dbEnum: "constraint_kind" },
  { file: "src/domain/org/schemas.ts", schema: "scopeKindSchema", dbEnum: "org_scope_kind" },
  { file: "src/domain/planning/schemas.ts", schema: "planWorkStatusSchema", dbEnum: "plan_work_status" },
];

/** Values declared in a `export const <name>Schema = z.enum([...])`. */
function readZodEnum(file, schema) {
  const source = readFileSync(file, "utf8");
  const match = source.match(
    new RegExp(`export const ${schema}\\s*=\\s*z\\.enum\\(\\[([\\s\\S]*?)\\]\\)`),
  );
  if (!match) {
    return null;
  }
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const dbEnums = new Map();
const rows = await client.query(`
  select t.typname as name, e.enumlabel as label
    from pg_type t join pg_enum e on e.enumtypid = t.oid
   order by t.typname, e.enumsortorder
`);
for (const row of rows.rows) {
  if (!dbEnums.has(row.name)) dbEnums.set(row.name, []);
  dbEnums.get(row.name).push(row.label);
}

let passed = 0;
let failed = 0;

for (const pair of PAIRS) {
  const fromCode = readZodEnum(pair.file, pair.schema);
  const fromDb = dbEnums.get(pair.dbEnum);

  if (!fromCode) {
    console.log(`FAIL  ${pair.schema}: не найдено в ${pair.file}`);
    failed += 1;
    continue;
  }
  if (!fromDb) {
    console.log(`FAIL  ${pair.dbEnum}: нет такого типа в базе`);
    failed += 1;
    continue;
  }

  const onlyCode = fromCode.filter((value) => !fromDb.includes(value));
  const onlyDb = fromDb.filter((value) => !fromCode.includes(value));

  if (onlyCode.length === 0 && onlyDb.length === 0) {
    console.log(`PASS  ${pair.schema} ↔ ${pair.dbEnum} (${fromCode.length} значений)`);
    passed += 1;
  } else {
    console.log(`FAIL  ${pair.schema} ↔ ${pair.dbEnum}`);
    if (onlyCode.length > 0) console.log(`        только в коде: ${onlyCode.join(", ")}`);
    if (onlyDb.length > 0) console.log(`        только в базе: ${onlyDb.join(", ")}`);
    failed += 1;
  }
}

await client.end();
console.log(`\n${passed}/${passed + failed} checks passed`);
process.exit(failed === 0 ? 0 : 1);
