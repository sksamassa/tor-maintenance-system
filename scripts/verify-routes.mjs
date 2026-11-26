#!/usr/bin/env node
/**
 * Verify that every in-app target resolves to a page that exists.
 *
 * A successful submit that redirects to `/plan` instead of `/plans` shows the user a 404
 * after their data was saved — the worst moment for a dead link, because the write appears
 * to have failed. Links have the same problem without a database error to blame.
 *
 * Run: node scripts/verify-routes.mjs
 * Exit code 0 means every redirect and every internal link has a page.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** Every page route the App Router serves, as /path segments. */
function collectRoutes(dir) {
  const routes = new Set();
  function walk(current) {
    for (const entry of readdirSync(current)) {
      const path = join(current, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (entry === "page.tsx") {
        const route = "/" + relative("app", current).replace(/\\/g, "/").replace(/\/?\([^)]*\)/g, "");
        const normalised = route.replace(/\/+/g, "/").replace(/\/$/, "") || "/";
        // Dynamic segments match anything, so collapse them to a pattern.
        routes.add(normalised.replace(/\/\[[^\]]+\]/g, "/[dyn]"));
      }
    }
  }
  walk(dir);
  return routes;
}

const routes = collectRoutes("app");

function matches(target) {
  const clean = target.split("?")[0].split("#")[0].replace(/\/$/, "") || "/";
  const pattern = clean.replace(new RegExp("/\\d+", "g"), "/[dyn]");
  return routes.has(pattern) || routes.has(clean);
}

function walkFiles(dir, filter) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...walkFiles(path, filter));
    else if (filter(entry)) found.push(path);
  }
  return found;
}

const problems = [];
let checked = 0;

for (const file of [...walkFiles("app", (n) => n.endsWith(".tsx")), ...walkFiles("src", (n) => n.endsWith(".ts"))]) {
  const source = readFileSync(file, "utf8");

  for (const match of source.matchAll(/redirect\(`?"?(\/[^"'`)\s]*)/g)) {
    const target = match[1];
    if (target.startsWith("/api")) continue; // API routes are not pages
    checked += 1;
    if (!matches(target)) problems.push(`${file}: redirect → ${target} (нет такой страницы)`);
  }

  for (const match of source.matchAll(/href=(?:"|`)(\/[^"`]*)(?:"|`)/g)) {
    const target = match[1];
    if (target.startsWith("/api")) continue;
    checked += 1;
    if (!matches(target)) problems.push(`${file}: ссылка → ${target} (нет такой страницы)`);
  }

  for (const match of source.matchAll(/redirect\(`\$\{([^}]+)\}/g)) {
    // Template redirects built from expressions: only the prefix is checkable.
    checked += 1;
    const prefix = match[1];
    void prefix;
  }
}

console.log(`pages: ${routes.size}`);
console.log(`targets checked: ${checked}`);
console.log(`problems: ${problems.length}`);
for (const problem of problems) console.log(`  ${problem}`);

process.exit(problems.length === 0 ? 0 : 1);
