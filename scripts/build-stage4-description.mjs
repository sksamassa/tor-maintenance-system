#!/usr/bin/env node
/**
 * Build the component description for stage 4 (DR-006: "описание компонентов диаграмм").
 *
 * The text is extracted from the `COMMENT ON` metadata already stored in the database,
 * so the description and the schema cannot disagree: every sentence here is the comment
 * a reader will also find in the metadata scripts.
 *
 * Run: node --env-file-if-exists=.env scripts/build-stage4-description.mjs
 * Output: docs/report/stage4-description.md
 */
import { writeFileSync, mkdirSync } from "node:fs";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const tables = await client.query(`
  select c.relname as table_name,
         obj_description(c.oid, 'pg_class') as comment
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'pgmigrations'
   order by c.relname
`);

const columns = await client.query(`
  select c.relname as table_name,
         a.attname as column_name,
         format_type(a.atttypid, a.atttypmod) as data_type,
         a.attnotnull as not_null,
         col_description(c.oid, a.attnum) as comment
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'r'
     and a.attnum > 0
     and not a.attisdropped
     and c.relname <> 'pgmigrations'
   order by c.relname, a.attnum
`);

const funcs = await client.query(`
  select p.proname as name,
         obj_description(p.oid, 'pg_proc') as comment
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in (
       'audit_normative_change', 'set_classifier_path', 'assert_instance_classifier_is_model',
       'issue_plan', 'guard_issued_plan_works', 'evaluate_parameter_reading'
     )
   order by p.proname
`);

const lines = [
  "# Этап 4. Описание компонентов модели хранения",
  "",
  "Описание сформировано из комментариев базы данных (`COMMENT ON`), поэтому совпадает",
  "со скриптами метаданных в Приложении 1.",
  "",
  `Сущностей: ${tables.rows.length}. Хранимых процедур и триггерных функций: ${funcs.rows.length}.`,
  "",
  "## Сущности",
  "",
];

for (const table of tables.rows) {
  lines.push(`### \`${table.table_name}\``, "");
  lines.push(table.comment ? `${table.comment}` : "_Описание отсутствует._", "");
  lines.push("| Столбец | Тип | Обязательный | Комментарий |");
  lines.push("|---|---|---|---|");

  for (const column of columns.rows.filter((c) => c.table_name === table.table_name)) {
    lines.push(
      `| \`${column.column_name}\` | ${column.data_type} | ${column.not_null ? "да" : "нет"} | ${
        column.comment ?? "—"
      } |`,
    );
  }
  lines.push("");
}

lines.push("## Процедуры и триггерные функции", "");
lines.push("| Функция | Назначение |");
lines.push("|---|---|");
for (const fn of funcs.rows) {
  lines.push(`| \`${fn.name}\` | ${fn.comment ?? "—"} |`);
}
lines.push("");

mkdirSync("docs/report", { recursive: true });
writeFileSync("docs/report/stage4-description.md", lines.join("\n"), "utf8");

const missingColumnComments = columns.rows.filter((c) => !c.comment).length;
console.log(`tables: ${tables.rows.length}`);
console.log(`columns: ${columns.rows.length} (без комментария: ${missingColumnComments})`);
console.log(`functions: ${funcs.rows.length}`);
await client.end();
