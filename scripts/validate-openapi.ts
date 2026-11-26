import { buildOpenApiDocument } from "@/shared/openapi";

/**
 * Structural validation of the generated OpenAPI document.
 *
 * Kept deliberately dependency-free (no YAML round-trip): the point is to fail fast
 * in the quality gate when the contract is malformed or a path lost its operationId,
 * which is what breaks code generation and contract tests downstream.
 */

interface OperationLike {
  operationId?: string;
  responses?: Record<string, unknown>;
  tags?: string[];
}

const doc = buildOpenApiDocument() as {
  openapi?: string;
  info?: { title?: string; version?: string };
  paths?: Record<string, Record<string, OperationLike>>;
  components?: { schemas?: Record<string, unknown>; securitySchemes?: Record<string, unknown> };
};

const problems: string[] = [];

if (typeof doc.openapi !== "string" || !doc.openapi.startsWith("3.1")) {
  problems.push(`openapi version must be 3.1.x, got ${String(doc.openapi)}`);
}

if (!doc.info?.title || !doc.info.version) {
  problems.push("info.title and info.version are required");
}

const paths = doc.paths ?? {};
if (Object.keys(paths).length === 0) {
  problems.push("no paths defined");
}

const httpMethods = ["get", "post", "put", "patch", "delete"];
let operationCount = 0;
const seenIds = new Set<string>();

for (const [path, item] of Object.entries(paths)) {
  if (!path.startsWith("/")) {
    problems.push(`path must start with "/": ${path}`);
  }
  for (const [method, operation] of Object.entries(item)) {
    if (!httpMethods.includes(method)) {
      continue;
    }
    operationCount += 1;
    const id = operation?.operationId;
    if (!id) {
      problems.push(`${method.toUpperCase()} ${path} has no operationId`);
    } else if (seenIds.has(id)) {
      problems.push(`duplicate operationId: ${id}`);
    } else {
      seenIds.add(id);
    }
    if (!operation.responses || Object.keys(operation.responses).length === 0) {
      problems.push(`${method.toUpperCase()} ${path} has no responses`);
    }
  }
}

if (problems.length > 0) {
  console.error("OpenAPI validation failed:");
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  process.exit(1);
}

const schemaCount = Object.keys(doc.components?.schemas ?? {}).length;
console.log(
  `OpenAPI ${doc.openapi}: ${Object.keys(paths).length} paths, ${operationCount} operations, ` +
    `${schemaCount} component schemas.`,
);
