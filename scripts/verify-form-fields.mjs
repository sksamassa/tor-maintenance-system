#!/usr/bin/env node
/**
 * Cross-check form field names against what their server actions read.
 *
 * A mismatch (`name="workId"` in the form, `formData.get("workTypeId")` in the action) is
 * invisible to the type system: FormData is a string-keyed bag. The action simply sees
 * null, validation fails, and the user gets "некорректные данные" for a form they filled
 * correctly. This script compares the two sides.
 *
 * Run: node scripts/verify-form-fields.mjs
 * Exit code 0 means every action's fields are provided by a form.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir, filter) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...walk(path, filter));
    else if (filter(entry)) found.push(path);
  }
  return found;
}

/** Fields each action reads: action name -> Set of formData keys. */
const actionFields = new Map();
for (const file of [...walk("src/domain", (name) => name === "actions.ts"), ...walk("src/auth", (name) => name === "actions.ts")]) {
  const source = readFileSync(file, "utf8");
  // Register every exported action, with or without a FormData parameter: an action that
  // takes none (logout) still legitimately appears as a form target.
  const matches = [...source.matchAll(/export async function (\w+)\s*\(/g)];
  matches.forEach((match, index) => {
    const start = match.index;
    const end = index + 1 < matches.length ? matches[index + 1].index : source.length;
    const body = source.slice(start, end);
    // A field read with a fallback (`|| null`, `?? 0`) or compared to a checkbox value is
    // optional by design: an unchecked box submits nothing, and a missing select is
    // defaulted. Only fields read bare are required from the form.
    const fields = new Set();
    for (const match of body.matchAll(/formData\.get\(["'](\w+)["']\)(.{0,14})/g)) {
      const [, name, after] = match;
      const optional = /^\s*(\|\||\?\?|===|!==)/.test(after);
      if (!optional) fields.add(name);
    }
    actionFields.set(match[1], { file, fields });
  });
}

/** Fields each form submits: action name -> Set of input names. */
const formFields = new Map();
for (const file of walk("app", (name) => name.endsWith(".tsx"))) {
  const source = readFileSync(file, "utf8");
  for (const form of source.matchAll(/<form\s+action=\{(\w+)\}[\s\S]*?<\/form>/g)) {
    const action = form[1];
    const names = new Set([...form[0].matchAll(/name="(\w+)"/g)].map((m) => m[1]));
    if (!formFields.has(action)) formFields.set(action, new Set());
    const existing = formFields.get(action);
    for (const name of names) existing.add(name);
  }
}

const problems = [];
let checked = 0;

for (const [action, { file, fields }] of actionFields) {
  if (fields.size === 0) continue; // redirect-only or parameterless actions
  const provided = formFields.get(action);
  if (!provided) {
    problems.push(`${action} (${file}): нет формы, вызывающей это действие`);
    continue;
  }
  checked += 1;
  for (const field of fields) {
    if (!provided.has(field)) {
      problems.push(`${action}: действие читает "${field}", ни одна форма его не передаёт`);
    }
  }
}

const unusedForms = [...formFields.keys()].filter((action) => !actionFields.has(action));

console.log(`actions with fields: ${checked}`);
console.log(`forms found: ${formFields.size}`);
for (const name of unusedForms) console.log(`  форма ссылается на неизвестное действие: ${name}`);
console.log(`problems: ${problems.length}`);
for (const problem of problems) console.log(`  ${problem}`);

process.exit(problems.length === 0 ? 0 : 1);
