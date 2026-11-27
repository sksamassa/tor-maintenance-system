#!/usr/bin/env node
/**
 * Render Graphviz sources to PNG figures for the report.
 *
 * Diagrams are written as `.dot` files in docs/diagrams and rendered here into
 * docs/report/figures. Graphviz comes from the `@viz-js/viz` WASM build, so nothing is
 * spawned — which matters because this environment forbids child processes — and `sharp`
 * rasterises the SVG at 2× for print.
 *
 * Usage:
 *   node scripts/render-uml.mjs            # render every .dot
 *   node scripts/render-uml.mjs group1     # render one by base name
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "node:fs";
import { join, basename } from "node:path";

import { instance } from "@viz-js/viz";
import sharp from "sharp";

const SOURCE_DIR = "docs/diagrams";
const TARGET_DIR = "docs/report/figures";
const SCALE = 2;

mkdirSync(TARGET_DIR, { recursive: true });

const only = process.argv.slice(2);
const files = readdirSync(SOURCE_DIR)
  .filter((name) => name.endsWith(".dot"))
  .filter((name) => only.length === 0 || only.includes(basename(name, ".dot")))
  .sort();

if (files.length === 0) {
  console.error(`no .dot sources in ${SOURCE_DIR}`);
  process.exit(1);
}

const viz = await instance();

for (const file of files) {
  const name = basename(file, ".dot");
  const source = readFileSync(join(SOURCE_DIR, file), "utf8");

  let svg;
  try {
    svg = viz.renderString(source, { format: "svg", engine: "dot" });
  } catch (error) {
    console.error(`FAIL  ${file}: ${error.message}`);
    process.exitCode = 1;
    continue;
  }

  const png = await sharp(Buffer.from(svg), { density: 72 * SCALE })
    .resize({ width: undefined })
    .png()
    .toBuffer();

  const target = join(TARGET_DIR, `${name}.png`);
  writeFileSync(target, png);

  const meta = await sharp(png).metadata();
  console.log(`${name}.png  ${meta.width}x${meta.height}  ${Math.round(png.length / 1024)} KB`);
}

if (!existsSync(TARGET_DIR)) {
  console.error("figure directory was not created");
  process.exitCode = 1;
}
