#!/usr/bin/env node
/**
 * Generate the ER diagram source (DR-006) from the live database.
 *
 * Reads tables, columns and foreign keys from PostgreSQL and emits a Mermaid
 * `erDiagram` plus a DBML file. Both are text, so the model is reviewable in the
 * repository and regenerable — a figure pasted into Word cannot do either.
 *
 * The assignment asks for Object-Relational (Metric) notation; Visio can be used for
 * the final figure, but this is the authoritative model it should be drawn from.
 *
 * Run: node --env-file-if-exists=.env scripts/build-er-diagram.mjs
 */
import { writeFileSync, mkdirSync } from "node:fs";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const tables = await client.query(`
  select c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'pgmigrations'
   order by c.relname
`);

const columns = await client.query(`
  select table_name, column_name, data_type, is_nullable,
         (select true from information_schema.table_constraints tc
            join information_schema.key_column_usage kcu
              on kcu.constraint_name = tc.constraint_name
           where tc.table_name = c.table_name
             and tc.constraint_type = 'PRIMARY KEY'
             and kcu.column_name = c.column_name) as is_pk
    from information_schema.columns c
   where table_schema = 'public'
   order by table_name, ordinal_position
`);

const foreignKeys = await client.query(`
  select con.conname,
         src.relname as source_table,
         (select att.attname from pg_attribute att
           where att.attrelid = con.conrelid and att.attnum = con.conkey[1]) as source_column,
         tgt.relname as target_table
    from pg_constraint con
    join pg_class src on src.oid = con.conrelid
    join pg_class tgt on tgt.oid = con.confrelid
    join pg_namespace n on n.oid = src.relnamespace
   where con.contype = 'f' and n.nspname = 'public'
   order by src.relname, con.conname
`);

const byTable = new Map();
for (const row of columns.rows) {
  if (!byTable.has(row.table_name)) {
    byTable.set(row.table_name, []);
  }
  byTable.get(row.table_name).push(row);
}

const fkByTable = new Map();
for (const fk of foreignKeys.rows) {
  if (!fkByTable.has(fk.source_table)) {
    fkByTable.set(fk.source_table, []);
  }
  fkByTable.get(fk.source_table).push(fk);
}

const mermaid = ["```mermaid", "erDiagram"];
for (const table of tables.rows) {
  const name = table.table_name;
  mermaid.push(`  ${name} {`);
  for (const column of byTable.get(name) ?? []) {
    const key = column.is_pk ? " PK" : "";
    const type = column.data_type.replace(/\s+/g, "_");
    mermaid.push(`    ${type} ${column.column_name}${key}`);
  }
  mermaid.push("  }");
}

for (const fk of foreignKeys.rows) {
  mermaid.push(
    `  ${fk.target_table} ||--o{ ${fk.source_table} : "${fk.source_column}"`,
  );
}
mermaid.push("```");

const dbml = tables.rows.map((table) => {
  const name = table.table_name;
  const cols = (byTable.get(name) ?? [])
    .map((c) => `  ${c.column_name} ${c.data_type}${c.is_nullable === "NO" ? " [not null]" : ""}`)
    .join("\n");
  return `Table ${name} {\n${cols}\n}`;
});

const relations = foreignKeys.rows.map(
  (fk) => `Ref: ${fk.source_table}.${fk.source_column} > ${fk.target_table}.id`,
);

mkdirSync("docs/report", { recursive: true });
writeFileSync(
  "docs/report/er-diagram.md",
  [
    "# Этап 4. Модель хранения — диаграмма «сущность–связь»",
    "",
    `Сущностей: ${tables.rows.length}, связей: ${foreignKeys.rows.length}.`,
    "Диаграмма сформирована скриптом `scripts/build-er-diagram.mjs` из живой схемы БД.",
    "",
    "## Mermaid",
    "",
    ...mermaid,
    "",
  ].join("\n"),
  "utf8",
);

writeFileSync(
  "docs/report/er-diagram.dbml",
  [`// Generated from the live schema. ${tables.rows.length} tables, ${foreignKeys.rows.length} FKs.`, "", ...dbml, "", ...relations, ""].join("\n"),
  "utf8",
);

// Machine-readable form for the figure renderer (scripts/render_diagrams.py).
writeFileSync(
  "docs/report/er-diagram.json",
  JSON.stringify(
    {
      columns: Object.fromEntries(byTable),
      edges: foreignKeys.rows.map((fk) => [fk.source_table, fk.target_table]),
    },
    null,
    2,
  ),
  "utf8",
);
console.log(`tables: ${tables.rows.length}`);
console.log(`columns: ${columns.rows.length}`);
console.log(`foreign keys: ${foreignKeys.rows.length}`);
await client.end();
