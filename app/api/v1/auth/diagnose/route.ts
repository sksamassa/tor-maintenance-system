import { NextResponse } from "next/server";

import { authenticate } from "@/auth/config";

/**
 * Development-only sign-in diagnostic.
 *
 * Runs the same `authenticate()` the login action uses, so what it reports is what
 * login does. Kept because the earlier Auth.js integration failed in a way that was
 * invisible from the browser.
 *
 * SECURITY: accepts a password in the query string; returns 404 in production.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not available" }, { status: 404 });
  }

  const url = new URL(request.url);
  const email = url.searchParams.get("email") ?? "";
  const password = url.searchParams.get("password") ?? "";

  if (!email || !password) {
    return NextResponse.json({ error: "pass ?email=...&password=..." }, { status: 400 });
  }

  try {
    const user = await authenticate(email, password);
    if (!user) {
      return NextResponse.json({ ok: false, failedAt: "credentials" });
    }
    return NextResponse.json({ ok: true, uid: user.id, roles: user.roles });
  } catch (cause) {
    return NextResponse.json({
      ok: false,
      failedAt: "exception",
      detail: cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause),
    });
  }
}
