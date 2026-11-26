#!/usr/bin/env node
/**
 * Build the stage-3 design class model (DR-005) from the codebase.
 *
 * Two sources, both real:
 *   - classes and operations from the exported declarations in src/domain/**,
 *   - entity attributes from the live database columns.
 *
 * Deriving the model this way means the diagram describes the system that exists. A
 * hand-drawn class model would describe the system as imagined on the day it was drawn.
 *
 * Run: node --env-file-if-exists=.env scripts/build-stage3-class-model.mjs
 * Output: docs/report/stage3-class-model.md
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

/** Bounded contexts, in the order they appear in the assignment. */
const CONTEXTS = [
  ["objects", "Объекты ТОР", ["tor_classifier", "equipment_instance"]],
  ["normative", "Нормативные данные ТОР", ["work_type", "maintenance_template", "template_work", "resource_type", "template_work_resource", "normative_rule"]],
  ["params", "Параметры и контроль", ["parameter_def", "parameter_constraint", "parameter_reading", "fault_type", "fault_record"]],
  ["planning", "Планирование и учёт ТОР", ["maintenance_plan", "plan_work", "work_execution", "resource_consumption"]],
  ["org", "Организация ТОР", ["role", "role_assignment"]],
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const columns = await client.query(`
  select c.relname as table_name, a.attname as column_name, format_type(a.atttypid, a.atttypmod) as data_type
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
     and c.relname <> 'pgmigrations'
   order by c.relname, a.attnum
`);

/** Exported functions and their signatures, per context folder. */
function operationsOf(folder) {
  const dir = join("src/domain", folder);
  let files;
  try {
    files = readdirSync(dir).filter((name) => name.endsWith(".ts"));
  } catch {
    return [];
  }

  const operations = [];
  for (const file of files) {
    const source = readFileSync(join(dir, file), "utf8");
    // Signatures wrap across lines, so match the name and let the paren scan below
    // find the closing bracket. A stricter regex silently loses the wrapped ones.
    for (const match of source.matchAll(/export async function (\w+)\s*\(([^)]*)\)/g)) {
      const [, name, rawParams] = match;
      const params = rawParams
        .split(",")
        .map((part) => part.trim().split(":")[0].trim())
        .filter((part) => part && !part.startsWith("//"))
        .join(", ");
      operations.push(`${name}(${params}) — ${file}`);
    }
  }
  return operations;
}

const lines = [
  "# Этап 3. Модель классов этапа проектирования",
  "",
  "Модель построена по реализованному коду и схеме базы данных: классы соответствуют",
  "ограниченным контекстам предметной области, атрибуты — столбцам таблиц, операции —",
  "экспортируемым функциям доменного слоя. Файл сформирован скриптом",
  "`scripts/build-stage3-class-model.mjs`.",
  "",
];

let classCount = 0;
let operationCount = 0;

for (const [folder, title, tables] of CONTEXTS) {
  const operations = operationsOf(folder);
  operationCount += operations.length;

  lines.push(`## ${title}`, "");
  lines.push(`Контекст: \`src/domain/${folder}\`.`, "");
  lines.push("### Классы-сущности", "");
  lines.push("| Класс | Атрибуты |");
  lines.push("|---|---|");

  for (const table of tables) {
    const attributes = columns.rows
      .filter((column) => column.table_name === table)
      .map((column) => `${column.column_name}: ${column.data_type}`)
      .join("; ");
    if (attributes) {
      classCount += 1;
      lines.push(`| \`${table}\` | ${attributes} |`);
    }
  }

  lines.push("", "### Операции доменного слоя", "");
  if (operations.length === 0) {
    lines.push("_Операции отсутствуют._");
  } else {
    lines.push("| Операция | Модуль |");
    lines.push("|---|---|");
    for (const operation of operations) {
      const [signature, file] = operation.split(" — ");
      lines.push(`| \`${signature}\` | \`${file}\` |`);
    }
  }
  lines.push("");
}

mkdirSync("docs/report", { recursive: true });
writeFileSync("docs/report/stage3-class-model.md", lines.join("\n"), "utf8");

console.log(`contexts: ${CONTEXTS.length}`);
console.log(`entity classes: ${classCount}`);
console.log(`operations: ${operationCount}`);
await client.end();
