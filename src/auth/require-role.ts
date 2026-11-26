import type { Session } from "next-auth";

import { auth } from "@/auth/config";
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

/** Map an Auth.js session to an Actor, or null when it carries no usable identity. */
function sessionToActor(session: Session | null): Actor | null {
  const user = session?.user;
  const id = Number(user?.id ?? Number.NaN);
  const hasValidId = Number.isFinite(id) && id > 0;

  if (!user || !hasValidId) {
    return null;
  }

  return {
    id,
    email: user.email ?? "",
    displayName: user.name ?? "",
    roles: user.roles ?? [],
  };
}

/** Read the current session, or null when unauthenticated. */
export async function getActor(): Promise<Actor | null> {
  return sessionToActor(await auth());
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
