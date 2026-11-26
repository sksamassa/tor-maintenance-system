import { createHmac, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";

import type { RoleCode } from "@/shared/zod-primitives";

/**
 * Cookie session.
 *
 * Replaces Auth.js after its credentials provider rejected valid credentials in this
 * environment while the same checks passed when called directly (see
 * /api/v1/auth/diagnose). A signed cookie is small enough to audit completely, which
 * matters more here than the features of a framework nobody can debug blind.
 *
 * Token format: `v1.<base64url(payload)>.<hmacHex>` where the HMAC covers
 * `v1.<payload>` using AUTH_SECRET. It is HttpOnly, SameSite=Lax, and Secure in
 * production.
 */

export const SESSION_COOKIE = "tor_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export interface SessionPayload {
  uid: number;
  email: string;
  name: string;
  roles: RoleCode[];
  /** Expiry as epoch milliseconds. */
  exp: number;
}

function secret(): string {
  const value = process.env.AUTH_SECRET;
  if (!value) {
    throw new Error("AUTH_SECRET is not set; sessions cannot be signed");
  }
  return value;
}

function sign(data: string): string {
  return createHmac("sha256", secret()).update(data).digest("hex");
}

export function createToken(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signed = `v1.${body}`;
  return `${signed}.${sign(signed)}`;
}

interface TokenParts {
  signed: string;
  body: string;
  signature: string;
}

/** Split and shape-check a token; null when it is not a v1 token at all. */
function splitToken(token: string | undefined): TokenParts | null {
  if (!token) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    return null;
  }
  const [, body, signature] = parts as [string, string, string];
  return { signed: `v1.${body}`, body, signature };
}

/** Constant-time comparison of the supplied signature with the expected one. */
function signatureMatches(signed: string, signature: string): boolean {
  const expected = Buffer.from(sign(signed), "utf8");
  const supplied = Buffer.from(signature, "utf8");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

/** Decode the payload and reject it when malformed or expired. */
function parsePayload(body: string): SessionPayload | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof (parsed as SessionPayload).uid !== "number" ||
      typeof (parsed as SessionPayload).exp !== "number"
    ) {
      return null;
    }

    const session = parsed as SessionPayload;
    return session.exp > Date.now() ? session : null;
  } catch {
    return null;
  }
}

/** Verify a token; returns null on any tampering, malformed input or expiry. */
export function verifyToken(token: string | undefined): SessionPayload | null {
  const parts = splitToken(token);
  if (!parts || !signatureMatches(parts.signed, parts.signature)) {
    return null;
  }
  return parsePayload(parts.body);
}

/** Issue the session cookie for an authenticated user. */
export async function startSession(payload: Omit<SessionPayload, "exp">): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, createToken({ ...payload, exp: Date.now() + SESSION_TTL_MS }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

/** Read the current session, or null when absent or invalid. */
export async function readSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return verifyToken(store.get(SESSION_COOKIE)?.value);
}

/** Clear the session cookie. */
export async function endSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
