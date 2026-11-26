#!/usr/bin/env node
/**
 * Aggregate quality gate.
 *
 * Runs every check required before a change may merge, in the order fixed by the
 * constitution's Development Workflow section, and stops at the first failure.
 *
 * Uses inherited stdio on purpose: the checks print their own diagnostics, and
 * piping would both hide them from the terminal and be blocked in sandboxed
 * environments.
 */
import { spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";
const pnpm = isWindows ? "pnpm.cmd" : "pnpm";

const steps = [
  ["typecheck", ["pnpm", "run", "typecheck"]],
  ["lint", ["pnpm", "run", "lint"]],
  ["unit tests", ["pnpm", "run", "test:unit"]],
  ["integration tests", ["pnpm", "run", "test:integration"]],
  ["contract tests", ["pnpm", "run", "test:contract"]],
  ["openapi validation", ["pnpm", "run", "openapi:validate"]],
  ["dependency audit", ["pnpm", "audit", "--audit-level=high"]],
  ["production build", ["pnpm", "run", "build"]],
];

const log = (message) => console.log(`\n=== ${message} ===`);

for (const [name, args] of steps) {
  log(name);
  const [command, ...rest] = args;
  const result = spawnSync(command === "pnpm" ? pnpm : command, rest, {
    stdio: "inherit",
    shell: isWindows,
  });

  if (result.error) {
    console.error(`\n[quality-gate] ${name} could not start: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`\n[quality-gate] ${name} failed with exit code ${result.status}`);
    process.exit(result.status ?? 1);
  }
}

log("all checks passed");
