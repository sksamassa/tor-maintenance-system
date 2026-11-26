import { verify } from "@node-rs/argon2";

import { getDb } from "@/db/client";
import type { RoleCode } from "@/shared/zod-primitives";

/**
 * Credential checking and role resolution.
 *
 * Deliberately framework-free: the same two functions are used by the sign-in action
 * and by the /api/v1/auth/diagnose endpoint, so what the diagnostic reports is exactly
 * what login does.
 */

export interface AuthenticatedUser {
  id: number;
  email: string;
  name: string;
  roles: RoleCode[];
}

/** Look up an active account and verify its password; null when either fails. */
export async function authenticate(
  email: string,
  password: string,
): Promise<AuthenticatedUser | null> {
  const user = await getDb()
    .selectFrom("app_user")
    .select(["id", "email", "password_hash", "display_name", "is_active"])
    .where("email", "=", email.trim().toLowerCase())
    .executeTakeFirst();

  if (!user || !user.is_active) {
    return null;
  }

  const passwordOk = await verify(user.password_hash, password);
  if (!passwordOk) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    name: user.display_name,
    roles: await resolveRoles(user.id),
  };
}

/** Resolve the active, currently-valid roles assigned to a user. */
export async function resolveRoles(userId: number): Promise<RoleCode[]> {
  const assignments = await getDb()
    .selectFrom("role_assignment")
    .innerJoin("role", "role.id", "role_assignment.role_id")
    .select(["role.code"])
    .where("role_assignment.user_id", "=", userId)
    .where("role.is_active", "=", true)
    .where((eb) =>
      eb.or([
        eb("role_assignment.valid_to", "is", null),
        eb(
          "role_assignment.valid_to",
          ">=",
          eb.val(new Date().toISOString().slice(0, 10)),
        ),
      ]),
    )
    .execute();

  return assignments.map((row) => row.code as RoleCode);
}
