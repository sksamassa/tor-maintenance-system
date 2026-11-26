import { NextResponse } from "next/server";

import { buildOpenApiDocument } from "@/shared/openapi";

/**
 * Serves the generated OpenAPI 3.1 contract.
 *
 * The document is produced from the Zod schemas at request time, so it cannot drift
 * from the validators the routes actually use.
 */
export function GET() {
  return NextResponse.json(buildOpenApiDocument(), {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
