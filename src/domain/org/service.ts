import { getDb } from "@/db/client";
import * as repo from "@/db/repositories/org.repository";
import { ValidationError } from "@/shared/errors";
import type { CreateRoleAssignmentInput, CreateRoleConstraintInput } from "@/domain/org/schemas";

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
/** Declared constraints on role assignment, with the owning role's code. */
export async function listConstraints() {
  return repo.listConstraints(getDb());
}

/** Add a constraint. The grammar is checked here; the validator enforces it later. */
export async function createConstraint(input: CreateRoleConstraintInput) {
  try {
    return await repo.insertConstraint(getDb(), input);
  } catch (error) {
    throw mapOrgError(error);
  }
}

/** Remove a constraint; returns false when it did not exist. */
export async function deleteConstraint(id: number): Promise<boolean> {
  return (await repo.deleteConstraint(getDb(), id)) > 0;
}

/** Role assignments with the holder and the role code. */
export async function listAssignments() {
  return repo.listAssignments(getDb());
}

/**
 * Assign a role.
 *
 * No eligibility check happens here: the database trigger decides, and its message names
 * the constraint that was violated. Translating that message into a validation error is
 * the whole job of this function.
 */
export async function createAssignment(input: CreateRoleAssignmentInput) {
  try {
    return await repo.insertAssignment(getDb(), input);
  } catch (error) {
    throw mapOrgError(error);
  }
}

/** Organization variants with their role composition. */
export async function listOrgVariants() {
  const [variants, links] = await Promise.all([
    repo.listVariants(getDb()),
    repo.listVariantRoles(getDb()),
  ]);

  return variants.map((variant) => ({
    ...variant,
    roles: links
      .filter((link) => link.org_variant_id === variant.id)
      .map((link) => link.role_code),
  }));
}

/**
 * Map a database refusal to a client-facing error.
 *
 * The validator raises with the constraint id and expression, which is exactly what the
 * caller needs to fix the request, so the message is passed through rather than replaced
 * by a generic one.
 */
function mapOrgError(error: unknown): Error {
  if (!(error instanceof Error)) {
    return new ValidationError("Операция отклонена базой данных");
  }

  if (/нарушает ограничение|неизвестную форму/u.test(error.message)) {
    return new ValidationError(error.message);
  }

  if (/uq_role_constraint/u.test(error.message)) {
    return new ValidationError("Такое ограничение уже задано для этой роли и области");
  }

  if (/uq_role_assignment/u.test(error.message)) {
    return new ValidationError("Эта роль уже назначена пользователю в указанной области");
  }

  return error;
}
/** Active users, for the assignment form. */
export async function listActiveUsers(): Promise<{ id: number; displayName: string }[]> {
  const rows = await getDb()
    .selectFrom("app_user")
    .select(["id", "display_name"])
    .where("is_active", "=", true)
    .orderBy("display_name", "asc")
    .execute();

  return rows.map((row) => ({ id: row.id, displayName: row.display_name }));
}
