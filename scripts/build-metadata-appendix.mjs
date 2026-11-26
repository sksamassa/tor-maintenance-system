#!/usr/bin/env node
/**
 * Build the metadata-script appendix (DR-007) from the real migrations.
 *
 * The assignment requires the appendix to contain the metadata scripts with comments.
 * Generating it from `db/migrations/*.sql` guarantees the appendix is the scripts that
 * actually created the schema, rather than a copy that can drift.
 *
 * Both `-- Up Migration` and `-- Down Migration` sections are included: the rollback
 * path is part of the script's value and the constitution requires it to be stated.
 *
 * Run: node scripts/build-metadata-appendix.mjs
 * Output: docs/report/appendix-1-metadata.md
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS_DIR = "db/migrations";
const OUTPUT = "docs/report/appendix-1-metadata.md";

const files = readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith(".sql"))
  .sort();

if (files.length === 0) {
  console.error(`No migrations found in ${MIGRATIONS_DIR}`);
  process.exit(1);
}

/** First sentence of the file's leading comment block, used as the section title. */
function describe(content, fallback) {
  const match = content.match(/^(?:--.*\n)+/);
  if (!match) {
    return fallback;
  }
  const firstMeaningful = match[0]
    .split("\n")
    .map((line) => line.replace(/^--\s?/, "").trim())
    .find((line) => line.length > 0 && !line.startsWith("Migration"));
  return firstMeaningful ?? fallback;
}

const sections = files.map((file) => {
  const content = readFileSync(join(MIGRATIONS_DIR, file), "utf8").trimEnd();
  const title = describe(content, file);
  return [
    `### ${file}`,
    "",
    `_${title}_`,
    "",
    "```sql",
    content,
    "```",
    "",
  ].join("\n");
});

const stats = {
  files: files.length,
  lines: files.reduce(
    (total, file) => total + readFileSync(join(MIGRATIONS_DIR, file), "utf8").split("\n").length,
    0,
  ),
  comments: files.reduce(
    (total, file) =>
      total +
      readFileSync(join(MIGRATIONS_DIR, file), "utf8")
        .split("\n")
        .filter((line) => /^\s*--/.test(line)).length,
    0,
  ),
};

const header = [
  "# Приложение 1. Скрипты метаданных",
  "",
  "Скрипты приведены в порядке применения. Каждая миграция содержит разделы",
  "`-- Up Migration` и `-- Down Migration`: путь отката указан для каждой таблицы,",
  "типа и функции. Все таблицы, столбцы и ограничения снабжены `COMMENT ON`",
  "(требование DR-007).",
  "",
  `Состав: ${stats.files} миграций, ${stats.lines} строк, ${stats.comments} строк комментариев.`,
  "",
  "Файл сформирован командой `node scripts/build-metadata-appendix.mjs` из",
  "`db/migrations/*.sql`; редактировать его вручную не следует.",
  "",
].join("\n");

mkdirSync("docs/report", { recursive: true });
writeFileSync(OUTPUT, `${header}\n${sections.join("\n")}`, "utf8");

console.log(`Wrote ${OUTPUT}`);
console.log(`  migrations: ${stats.files}`);
console.log(`  sql lines: ${stats.lines}`);
console.log(`  comment lines: ${stats.comments}`);
