#!/usr/bin/env node
/**
 * Emit (or check) a static copy of the generated OpenAPI document.
 *
 * The application serves its contract at /api/openapi.json, built from the Zod schemas at
 * request time. A reviewer who wants to read the contract without starting a server needs a
 * file, and a file that nothing regenerates rots — the older hand-written YAML in the same
 * directory drifted by thirteen paths before anyone noticed.
 *
 * Usage:
 *   node scripts/emit-openapi.mjs           # write the file
 *   node scripts/emit-openapi.mjs --check   # fail if the file is out of date
 */
import { readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { resolve } from "node:path";

// The document module imports "@/…", which only the bundler understood; register the same
// resolver the contract suites use before importing it.
register("../tests/helpers/alias-loader.mjs", import.meta.url);

const { buildOpenApiDocument } = await import("../src/shared/openapi.ts");

const TARGET = resolve("specs/001-tor-management-system/contracts/openapi.runtime.json");
const document = buildOpenApiDocument();
const serialised = JSON.stringify(document, null, 2) + "\n";

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(TARGET, "utf8");
  } catch {
    console.error(`FAIL  ${TARGET} отсутствует; запустите node scripts/emit-openapi.mjs`);
    process.exit(1);
  }
  if (current !== serialised) {
    console.error(
      `FAIL  ${TARGET} устарел: перегенерируйте командой node scripts/emit-openapi.mjs`,
    );
    process.exit(1);
  }
  const paths = Object.keys((document).paths ?? {}).length;
  console.log(`PASS  контракт соответствует коду (${paths} путей)`);
  process.exit(0);
}

writeFileSync(TARGET, serialised, "utf8");
const paths = Object.keys((document).paths ?? {}).length;
console.log(`записано ${TARGET} (${paths} путей)`);
