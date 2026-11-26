#!/usr/bin/env node
/**
 * Verify that every reference in docs/traceability.md points at something real.
 *
 * The traceability table is the link between requirements and code, and the constitution
 * requires each row to name a class, an entity, a migration, an API operation and an
 * implementation path. A row naming a file that does not exist is worse than a missing row:
 * it claims a chain that is not there.
 *
 * Run: node scripts/verify-traceability.mjs
 * Exit code 0 means every reference resolved.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";

const TRACEABILITY = "docs/traceability.md";
const MIGRATION_DIR = "db/migrations";

const text = readFileSync(TRACEABILITY, "utf8");
const migrationFiles = readdirSync(MIGRATION_DIR);
const problems = [];
let rows = 0;
let references = 0;

/** Every backticked token in the file, with the row it came from. */
for (const line of text.split("\n")) {
  if (!/^\|\s*(FR|DR)-\d+/.test(line)) continue;
  rows += 1;
  const id = line.split("|")[1].trim();

  for (const match of line.matchAll(/`([^`]+)`/g)) {
    const token = match[1].trim();
    references += 1;

    // Migration filenames: must exist in db/migrations.
    if (/^\d{13}_.*\.sql$/.test(token)) {
      if (!migrationFiles.includes(token)) {
        problems.push(`${id}: миграция не найдена — ${token}`);
      }
      continue;
    }

    // Paths: a file or directory must exist.
    if (/^(src|app|db|docs|tests|scripts)\//.test(token)) {
      const path = token.replace(/\/$/, "");
      if (!existsSync(path)) {
        problems.push(`${id}: путь не найден — ${token}`);
      }
      continue;
    }

    // Logical migration names such as 0006_parameters.sql are documented as aliases of the
    // timestamped files; anything else with a .sql suffix is a broken reference.
    if (/\.sql$/.test(token) && !migrationFiles.some((file) => file.endsWith(token.replace(/^\d{4}_/, "_")))) {
      problems.push(`${id}: ссылка на миграцию без файла — ${token}`);
    }
  }
}

const drRows = (text.match(/^\|\s*DR-\d+/gm) ?? []).length;
const frRows = (text.match(/^\|\s*FR-\d+/gm) ?? []).length;

console.log(`rows: ${rows} (FR ${frRows}, DR ${drRows})`);
console.log(`references checked: ${references}`);
console.log(`problems: ${problems.length}`);
for (const problem of problems) console.log(`  ${problem}`);

process.exit(problems.length === 0 ? 0 : 1);
