/**
 * Resolve hook for the "@/" path alias, used by suites that run under `node --import`.
 *
 * The application code imports `@/db/client` and similar; only the bundler understood that
 * alias. Running the same modules under Node needs a resolver, and `module.register` provides
 * one in-process — no child process, so it works where Vitest's bundler cannot start.
 */
import process from "node:process";
import { pathToFileURL } from "node:url";
import { resolve as resolvePath } from "node:path";

const SRC = resolvePath(process.cwd(), "src");

/** Extensions tried in order when an aliased path has none. */
const EXTENSIONS = [".ts", ".tsx", ".mjs", ".js"];

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const target = resolvePath(SRC, specifier.slice(2));
    for (const extension of [...EXTENSIONS, ""]) {
      const candidate = target + extension;
      try {
        return await nextResolve(pathToFileURL(candidate).href, context);
      } catch {
        // Try the next extension.
      }
    }
  }
  return nextResolve(specifier, context);
}
