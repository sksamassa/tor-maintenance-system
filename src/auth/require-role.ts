import { redirect } from "next/navigation";

import { readSession } from "@/auth/session";
import { ForbiddenError, UnauthorizedError } from "@/shared/errors";
import type { RoleCode } from "@/shared/zod-primitives";

/**
 * The authenticated caller.
 *
 * Plan identity and authorization are separate concerns: `Actor` answers "who", and
 * `requireRole` answers "may they".
 */
export interface Actor {
  id: number;
  email: string;
  displayName: string;
  roles: RoleCode[];
}

/** Read the current session, or null when unauthenticated. */
export async function getActor(): Promise<Actor | null> {
  const session = await readSession();
  if (!session) {
    return null;
  }

  return {
    id: session.uid,
    email: session.email,
    displayName: session.name,
    roles: session.roles,
  };
}

/**
 * Require an authenticated caller holding at least one of `roles`.
 *
 * Fails closed: calling this with no roles denies rather than allows, so a route that
 * forgets to name a role cannot accidentally become public (constitution,
 * Principle I). Use requireAuth() when any authenticated user is acceptable.
 */
export async function requireRole(...roles: RoleCode[]): Promise<Actor> {
  const actor = await getActor();

  if (!actor) {
    throw new UnauthorizedError();
  }

  if (roles.length === 0 || !roles.some((role) => actor.roles.includes(role))) {
    throw new ForbiddenError();
  }

  return actor;
}

/** Require any authenticated caller, regardless of role. */
export async function requireAuth(): Promise<Actor> {
  const actor = await getActor();

  if (!actor) {
    throw new UnauthorizedError();
  }

  return actor;
}

/**
 * Page-level guard: redirect to the login screen instead of throwing.
 *
 * `requireAuth()` throws `UnauthorizedError`, which is right for an API route — the client
 * receives 401 — but wrong in a server component: an uncaught throw renders the error
 * boundary, so a visitor with no session sees a 500 instead of the login form. The layout
 * redirects too; this removes the race between the two.
 */
export async function requirePageAuth(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) {
    redirect("/login");
  }
  return actor;
}
