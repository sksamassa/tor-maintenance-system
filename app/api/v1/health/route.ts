import { NextResponse } from "next/server";
import { sql } from "kysely";

import { getDb } from "@/db/client";

/**
 * Health check.
 *
 * Exists chiefly for diagnosis: it reports whether the server process can see its
 * configuration and reach PostgreSQL. A login failure caused by a missing
 * DATABASE_URL or an unreachable database shows up here immediately, instead of
 * masquerading as "invalid credentials".
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const configured = Boolean(process.env.DATABASE_URL);
  let database = false;
  let error: string | undefined;

  if (configured) {
    try {
      await sql`select 1`.execute(getDb());
      database = true;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  } else {
    error = "DATABASE_URL is not set in the server process";
  }

  const status = configured && database ? "ok" : "degraded";

  return NextResponse.json(
    { status, database, configuredAuth: Boolean(process.env.AUTH_SECRET), error },
    { status: status === "ok" ? 200 : 503 },
  );
}
