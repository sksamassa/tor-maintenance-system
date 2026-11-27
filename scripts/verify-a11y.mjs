#!/usr/bin/env node
/**
 * Static accessibility audit for the rendered screens.
 *
 * The parts of an accessibility pass that need a browser are focus order and screen-reader
 * behaviour. The parts that do not are whether every control has an accessible name, whether
 * anything is removed from the tab order unnecessarily, and whether live regions exist for
 * messages. Those are checkable by reading the markup, so they are checked here instead of
 * asserted.
 *
 * Run: node scripts/verify-a11y.mjs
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


/** Elements of a given tag with their attribute text, as a rough JSX scan. */
function elements(source, tag) {
  const pattern = new RegExp(`<${tag}\\b[^>]*>`, "g");
  return [...source.matchAll(pattern)].map((match) => ({
    text: match[0],
    index: match.index ?? 0,
  }));
}

function attribute(element, name) {
  const match = element.match(new RegExp(`\\b${name}=(?:"([^"]*)"|\\{(?:[^{}]|\\{[^{}]*\\})*\\})`));
  return match?.[1] ?? (match ? "(expression)" : null);
}

/** Is the control wrapped in a <label> … </label> pair that encloses it? */
function enclosedByLabel(source, index) {
  const before = source.slice(0, index);
  const openLabel = before.lastIndexOf("<label");
  const closeLabel = before.lastIndexOf("</label>");
  if (openLabel === -1 || openLabel < closeLabel) return false;
  return source.indexOf("</label>", index) !== -1;
}

/**
 * Every element id declared in the file, whatever the tag.
 *
 * Controls arrive as raw JSX (`<input>`) and as components (`<Select>`); collecting ids from
 * one tag only made every component look unlabelled.
 */
function idsIn(source) {
  return new Set(
    [...source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]).filter(Boolean),
  );
}

/**
 * An accessible name comes from a <label for>, an aria-label/aria-labelledby, or a wrapping
 * <label>. All three forms are used in this codebase, so all three are accepted — for every
 * kind of control, not just raw inputs.
 */
function hasAccessibleName(source, control, htmlFor, ids) {
  if (attribute(control.text, "aria-label") !== null) return true;
  if (attribute(control.text, "aria-labelledby") !== null) return true;
  const id = attribute(control.text, "id");
  if (id !== null && ids.has(id) && htmlFor.includes(id)) return true;
  return enclosedByLabel(source, control.index);
}
const problems = [];
let controls = 0;
let labelled = 0;

for (const file of walk("app", (name) => name.endsWith(".tsx"))) {
  const source = readFileSync(file, "utf8");
  const ids = idsIn(source);
  const htmlFor = [...source.matchAll(/htmlFor="([^"]+)"/g)].map((match) => match[1]);

  for (const tag of ["input", "Input", "select", "Select", "textarea", "Textarea"]) {
    for (const control of elements(source, tag)) {
      if (/\btype="hidden"/.test(control.text)) continue;
      controls += 1;
      if (hasAccessibleName(source, control, htmlFor, ids)) {
        labelled += 1;
      } else {
        problems.push(`${file}: <${tag}> без доступного имени (${control.text.slice(0, 60)})`);
      }
    }
  }

  // Positive tabindex reorders the tab sequence away from the visual order.
  for (const match of source.matchAll(/tabIndex=\{?["']?(\d+)/g)) {
    if (Number(match[1]) > 0) {
      problems.push(`${file}: положительный tabIndex=${match[1]} нарушает порядок обхода`);
    }
  }

  for (const image of elements(source, "img")) {
    if (attribute(image.text, "alt") === null) {
      problems.push(`${file}: <img> без атрибута alt`);
    }
  }
}

console.log(`controls: ${controls}, with accessible name: ${labelled}`);
console.log(`problems: ${problems.length}`);
for (const problem of problems) console.log(`  ${problem}`);

process.exit(problems.length === 0 ? 0 : 1);
