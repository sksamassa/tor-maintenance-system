#!/usr/bin/env node
/**
 * Emit (or check) static copies of the generated OpenAPI document: JSON and Markdown.
 *
 * The application serves its contract at /api/openapi.json, built from the Zod schemas at
 * request time. Two static copies make it readable without starting a server:
 *
 *   contracts/openapi.runtime.json  — machine-readable, for tooling
 *   docs/api.md                     — human-readable reference, for a reader or examiner
 *
 * Both are regenerated here and both are checked by the quality gate, because a copy that
 * nothing verifies rots: the older hand-written YAML in the same directory drifted by
 * thirteen paths before anyone noticed.
 *
 * Usage:
 *   node scripts/emit-openapi.mjs           # write both files
 *   node scripts/emit-openapi.mjs --check   # fail if either file is out of date
 */
import { readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { resolve } from "node:path";

// The document module imports "@/…", which only the bundler understood; register the same
// resolver the contract suites use before importing it.
register("../tests/helpers/alias-loader.mjs", import.meta.url);

const { buildOpenApiDocument } = await import("../src/shared/openapi.ts");

const JSON_TARGET = resolve("specs/001-tor-management-system/contracts/openapi.runtime.json");
const MD_TARGET = resolve("docs/api.md");

const METHODS = ["get", "post", "put", "patch", "delete"];

const document = buildOpenApiDocument();

const escapeCell = (text) =>
  String(text ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\n+/g, " ")
    .trim();

/* ------------------------------------------------------------------- schema rendering */

function typeDetails(schema) {
  const details = [];
  if (schema.format) details.push(schema.format);
  if (schema.enum) details.push(schema.enum.map((value) => `\`${value}\``).join(", "));
  if (schema.type === "integer" && schema.exclusiveMinimum === 0) details.push("> 0");
  if (schema.nullable) details.push("nullable");
  return details;
}

function typeName(schema) {
  if (!schema) return "—";
  if (schema.type === "array") return `array<${typeName(schema.items)}>`;
  const union = schema.oneOf ?? schema.anyOf;
  if (union) return union.map((member) => typeName(member)).join(" \\| ");

  const base = schema.type ?? (schema.properties ? "object" : "any");
  const details = typeDetails(schema);
  return details.length > 0 ? `${base} (${details.join("; ")})` : base;
}

function fieldRows(schema) {
  const properties = schema?.properties ?? {};
  const required = new Set(schema?.required ?? []);
  return Object.entries(properties).map(([name, property]) => ({
    name,
    type: typeName(property),
    required: required.has(name),
    description: property.description ?? "",
  }));
}

/* ------------------------------------------------------------------- block rendering */

function renderParameters(parameters) {
  if (!parameters || parameters.length === 0) return [];
  return [
    "**Параметры**",
    "",
    "| Имя | Где | Тип | Обязателен | Описание |",
    "|-----|-----|-----|------------|----------|",
    ...parameters.map(
      (parameter) =>
        `| ${escapeCell(parameter.name)} | ${escapeCell(parameter.in)} | ${escapeCell(
          typeName(parameter.schema),
        )} | ${parameter.required ? "да" : "нет"} | ${escapeCell(parameter.description)} |`,
    ),
    "",
  ];
}

function renderBodyTable(rows) {
  if (rows.length === 0) return [];
  return [
    "| Поле | Тип | Обязательно | Описание |",
    "|------|-----|-------------|----------|",
    ...rows.map(
      (row) =>
        `| \`${escapeCell(row.name)}\` | ${escapeCell(row.type)} | ${
          row.required ? "да" : "нет"
        } | ${escapeCell(row.description)} |`,
    ),
  ];
}

function renderBody(requestBody) {
  const schema = requestBody?.content?.["application/json"]?.schema;
  if (!schema) return [];

  const rows = fieldRows(schema);
  const lines = [`**Тело запроса**${requestBody.required ? " (обязательно)" : ""}`, ""];
  lines.push(...(rows.length > 0 ? renderBodyTable(rows) : [`Тип: ${typeName(schema)}`]));
  lines.push("");
  return lines;
}

function renderResponses(responses = {}) {
  return [
    "**Ответы**",
    "",
    "| Код | Описание |",
    "|-----|----------|",
    ...Object.entries(responses).map(
      ([code, response]) => `| ${code} | ${escapeCell(response.description)} |`,
    ),
    "",
  ];
}

function renderOperation(path, method, operation) {
  const title = operation.summary ?? operation.operationId ?? "";
  const lines = [`### \`${method.toUpperCase()} ${path}\`${title ? ` — ${title}` : ""}`, ""];
  if (operation.operationId) {
    lines.push(`*operationId:* \`${operation.operationId}\``, "");
  }
  lines.push(...renderParameters(operation.parameters));
  lines.push(...renderBody(operation.requestBody));
  lines.push(...renderResponses(operation.responses));
  return lines;
}

/* ---------------------------------------------------------------------- document parts */

function methodsOf(item) {
  return METHODS.filter((method) => Boolean(item[method]));
}

function renderIndex(paths) {
  const rows = [];
  for (const [path, item] of paths) {
    for (const method of methodsOf(item)) {
      rows.push(
        `| \`${method.toUpperCase()}\` | \`${escapeCell(path)}\` | ${escapeCell(
          item[method].summary ?? item[method].operationId ?? "",
        )} |`,
      );
    }
  }
  return ["## Состав интерфейса", "", "| Метод | Путь | Назначение |", "|-------|------|------------|", ...rows, ""];
}

function pathsForTag(paths, tagName) {
  return paths
    .map((entry) => ({
      path: entry[0],
      item: entry[1],
      operations: methodsOf(entry[1]).filter((method) =>
        (entry[1][method].tags ?? []).includes(tagName),
      ),
    }))
    .filter((entry) => entry.operations.length > 0);
}

function renderTag(tag, paths) {
  const tagged = pathsForTag(paths, tag.name);
  if (tagged.length === 0) return [];

  const lines = [`## ${tag.name}${tag.description ? ` — ${tag.description}` : ""}`, ""];
  for (const entry of tagged) {
    for (const method of entry.operations) {
      lines.push(...renderOperation(entry.path, method, entry.item[method]));
    }
  }
  return lines;
}

function isUntagged(item, tags) {
  const operations = methodsOf(item);
  return operations.every((method) =>
    (item[method].tags ?? []).every((name) => !tags.some((tag) => tag.name === name)),
  );
}

function renderUntagged(paths, tags) {
  const untagged = paths.filter(([, item]) => isUntagged(item, tags));
  if (untagged.length === 0) return [];

  const lines = ["## Прочие операции", ""];
  for (const [path, item] of untagged) {
    for (const method of methodsOf(item)) {
      lines.push(...renderOperation(path, method, item[method]));
    }
  }
  return lines;
}

function renderHeader(doc) {
  return [
    `# ${doc.info?.title ?? "API"}`,
    "",
    `*Версия контракта: ${doc.info?.version ?? "—"} · OpenAPI ${doc.openapi}*`,
    "",
    ...(doc.info?.description ? [doc.info.description, ""] : []),
    "> Файл сформирован из схем Zod командой `node scripts/emit-openapi.mjs`. " +
      "Ручные правки будут потеряны: изменяйте схемы, а не этот документ. " +
      "Машиночитаемая копия — `contracts/openapi.runtime.json`, " +
      "действующий документ приложения — `GET /api/openapi.json`.",
    "",
  ];
}

function renderMarkdown(doc) {
  const paths = Object.entries(doc.paths ?? {});
  const tags = doc.tags ?? [];

  const lines = [
    ...renderHeader(doc),
    ...renderIndex(paths),
    ...tags.flatMap((tag) => renderTag(tag, paths)),
    ...renderUntagged(paths, tags),
  ];

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/* ------------------------------------------------------------------------------ output */

const outputs = [
  { target: JSON_TARGET, content: JSON.stringify(document, null, 2) + "\n" },
  { target: MD_TARGET, content: renderMarkdown(document) },
];

const pathCount = Object.keys(document.paths ?? {}).length;
const operationCount = Object.values(document.paths ?? {}).reduce(
  (sum, item) => sum + methodsOf(item).length,
  0,
);

if (process.argv.includes("--check")) {
  let failed = false;
  for (const { target, content } of outputs) {
    let current = "";
    try {
      current = readFileSync(target, "utf8");
    } catch {
      console.error(`FAIL  ${target} отсутствует; запустите node scripts/emit-openapi.mjs`);
      failed = true;
      continue;
    }
    if (current !== content) {
      console.error(`FAIL  ${target} устарел: перегенерируйте node scripts/emit-openapi.mjs`);
      failed = true;
    }
  }
  if (failed) process.exit(1);
  console.log(`PASS  контракт соответствует коду (${pathCount} путей, ${operationCount} операций)`);
  process.exit(0);
}

for (const { target, content } of outputs) {
  writeFileSync(target, content, "utf8");
  console.log(`записано ${target}`);
}
console.log(`путей: ${pathCount}, операций: ${operationCount}`);
