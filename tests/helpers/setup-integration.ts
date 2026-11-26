import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Integration-test setup: load .env without a dotenv dependency.
 *
 * Vitest does not read .env files for Node targets, and adding a package just for
 * this would be heavier than the twenty lines below. Existing environment variables
 * always win, so a CI runner can inject its own values.
 */
function loadEnvFile(path: string): void {
  if (!existsSync(path)) {
    return;
  }

  for (const rawLine of readFileSync(path, "utf8").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const separator = line.indexOf("=");
    if (separator === -1) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(resolve(process.cwd(), ".env"));

// Vitest already sets NODE_ENV=test and VITEST=true; src/db/client.ts honours both,
// so the test database is selected without mutating the read-only NODE_ENV here.

if (!process.env.TEST_DATABASE_URL) {
  throw new Error(
    "TEST_DATABASE_URL is not set; copy .env.example to .env and point it at tor_test",
  );
}
