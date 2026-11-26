import { getDb } from "@/db/client";

/**
 * Organization model (bounded context `org`).
 *
 * Phase 6 will add role constraints, assignments and variants as first-class concepts;
 * this read model exists now because the roles screen and the session both need it.
 */

export interface RoleWithHolders {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
  holders: string[];
}

/** Roles with the display names of the users currently holding them. */
export async function listRolesWithHolders(): Promise<RoleWithHolders[]> {
  const [roles, assignments] = await Promise.all([
    getDb()
      .selectFrom("role")
      .select(["id", "code", "name", "is_active"])
      .orderBy("code", "asc")
      .execute(),
    getDb()
      .selectFrom("role_assignment")
      .innerJoin("app_user", "app_user.id", "role_assignment.user_id")
      .select([
        "role_assignment.role_id",
        "app_user.display_name",
        "app_user.is_active as user_active",
      ])
      .execute(),
  ]);

  return roles.map((role) => ({
    id: role.id,
    code: role.code,
    name: role.name,
    isActive: role.is_active,
    holders: assignments
      .filter((assignment) => assignment.role_id === role.id && assignment.user_active)
      .map((assignment) => assignment.display_name),
  }));
}
