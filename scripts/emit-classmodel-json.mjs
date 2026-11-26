#!/usr/bin/env node
/**
 * Emit the stage-3 class model as JSON for the figure renderer.
 *
 * Same sources as `build-stage3-class-model.mjs`: entity attributes come from the live
 * database columns, operations from the exported declarations in `src/domain/**`.
 * Kept separate so the Markdown table generator stays readable.
 *
 * Run: node --env-file-if-exists=.env scripts/emit-classmodel-json.mjs
 * Output: docs/report/stage3-class-model.json
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const CONTEXTS = [
  ["objects", "Объекты ТОР", ["tor_classifier", "equipment_instance"]],
  [
    "normative",
    "Нормативные данные",
    ["work_type", "maintenance_template", "template_work", "template_work_resource", "resource_type", "normative_rule"],
  ],
  [
    "params",
    "Параметры и контроль",
    ["parameter_def", "parameter_constraint", "parameter_reading", "fault_type", "fault_record"],
  ],
  ["planning", "Планирование и учёт", ["maintenance_plan", "plan_work", "work_execution", "resource_consumption"]],
  ["org", "Организация ТОР", ["role", "role_assignment"]],
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const columns = await client.query(`
  select c.relname as table_name, a.attname as column_name
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
     and c.relname <> 'pgmigrations'
   order by c.relname, a.attnum
`);

function operationsOf(folder) {
  let files;
  try {
    files = readdirSync(join("src/domain", folder)).filter((name) => name.endsWith(".ts"));
  } catch {
    return [];
  }

  const operations = [];
  for (const file of files) {
    const source = readFileSync(join("src/domain", folder, file), "utf8");
    for (const match of source.matchAll(/export async function (\w+)\s*\(/g)) {
      operations.push(`${match[1]}()`);
    }
  }
  return [...new Set(operations)];
}

const contexts = CONTEXTS.map(([folder, title, tables]) => ({
  title,
  classes: tables
    .map((table) => ({
      name: table,
      attributes: columns.rows
        .filter((column) => column.table_name === table)
        .map((column) => column.column_name),
    }))
    .filter((entry) => entry.attributes.length > 0),
  operations: operationsOf(folder),
}));

writeFileSync(
  "docs/report/stage3-class-model.json",
  JSON.stringify({ contexts }, null, 2),
  "utf8",
);

const classCount = contexts.reduce((total, context) => total + context.classes.length, 0);
const operationCount = contexts.reduce((total, context) => total + context.operations.length, 0);
console.log(`contexts: ${contexts.length}`);
console.log(`classes: ${classCount}`);
console.log(`operations: ${operationCount}`);

await client.end();
