import type { OrgScopeKind } from "@/db/schema";
import type { Executor } from "@/db/repositories/executor";

/**
 * Organization model repository: role constraints, assignments and variants.
 *
 * The assignment validator lives in the database (`check_role_assignment`), so this layer
 * performs no eligibility checks of its own — it inserts and lets the trigger decide. That
 * keeps the rule in one place and means a direct SQL session cannot bypass it.
 *
 * Select lists are written out explicitly rather than built by mapping a column array:
 * Kysely infers result types from literal column names, and a computed list degrades every
 * result to a string index signature.
 */

export type OrgScope = OrgScopeKind;

export interface RoleConstraintRow {
  id: number;
  role_id: number;
  scope_kind: OrgScope;
  scope_id: number | null;
  expression: string;
}

export interface RoleConstraintWithRole extends RoleConstraintRow {
  role_code: string;
  role_name: string;
}

export interface RoleAssignmentRow {
  id: number;
  role_id: number;
  user_id: number;
  scope_kind: OrgScope;
  scope_id: number | null;
  valid_from: string;
  valid_to: string | null;
}

export interface RoleAssignmentWithUser extends RoleAssignmentRow {
  role_code: string;
  user_email: string;
  display_name: string;
}

export interface OrgVariantRow {
  id: number;
  code: string;
  name: string;
  is_active: boolean;
}

export async function listConstraints(db: Executor): Promise<RoleConstraintWithRole[]> {
  return db
    .selectFrom("role_constraint")
    .innerJoin("role", "role.id", "role_constraint.role_id")
    .select([
      "role_constraint.id",
      "role_constraint.role_id",
      "role_constraint.scope_kind",
      "role_constraint.scope_id",
      "role_constraint.expression",
      "role.code as role_code",
      "role.name as role_name",
    ])
    .orderBy("role.code", "asc")
    .orderBy("role_constraint.id", "asc")
    .execute();
}

export async function insertConstraint(
  db: Executor,
  input: {
    roleId: number;
    scopeKind: OrgScope;
    scopeId: number | null;
    expression: string;
  },
): Promise<RoleConstraintRow> {
  return db
    .insertInto("role_constraint")
    .values({
      role_id: input.roleId,
      scope_kind: input.scopeKind,
      scope_id: input.scopeId,
      expression: input.expression,
    })
    .returning(["id", "role_id", "scope_kind", "scope_id", "expression"])
    .executeTakeFirstOrThrow();
}

export async function deleteConstraint(db: Executor, id: number): Promise<number> {
  const result = await db.deleteFrom("role_constraint").where("id", "=", id).executeTakeFirst();
  return Number(result.numDeletedRows ?? 0);
}

export async function listAssignments(db: Executor): Promise<RoleAssignmentWithUser[]> {
  return db
    .selectFrom("role_assignment")
    .innerJoin("role", "role.id", "role_assignment.role_id")
    .innerJoin("app_user", "app_user.id", "role_assignment.user_id")
    .select([
      "role_assignment.id",
      "role_assignment.role_id",
      "role_assignment.user_id",
      "role_assignment.scope_kind",
      "role_assignment.scope_id",
      "role_assignment.valid_from",
      "role_assignment.valid_to",
      "role.code as role_code",
      "app_user.email as user_email",
      "app_user.display_name as display_name",
    ])
    .orderBy("app_user.display_name", "asc")
    .orderBy("role.code", "asc")
    .execute();
}

export async function insertAssignment(
  db: Executor,
  input: {
    roleId: number;
    userId: number;
    scopeKind: OrgScope;
    scopeId: number | null;
    validFrom?: string;
    validTo?: string | null;
  },
): Promise<RoleAssignmentRow> {
  return db
    .insertInto("role_assignment")
    .values({
      role_id: input.roleId,
      user_id: input.userId,
      scope_kind: input.scopeKind,
      scope_id: input.scopeId,
      // The column has a DEFAULT current_date, but Kysely types it as required, so the
      // default is expressed here rather than relying on the database.
      valid_from: input.validFrom ?? new Date().toISOString().slice(0, 10),
      valid_to: input.validTo ?? null,
    })
    .returning([
      "id",
      "role_id",
      "user_id",
      "scope_kind",
      "scope_id",
      "valid_from",
      "valid_to",
    ])
    .executeTakeFirstOrThrow();
}

export async function listVariants(db: Executor): Promise<OrgVariantRow[]> {
  return db
    .selectFrom("org_variant")
    .select(["id", "code", "name", "is_active"])
    .orderBy("code", "asc")
    .execute();
}

export async function listVariantRoles(
  db: Executor,
): Promise<{ org_variant_id: number; role_code: string }[]> {
  return db
    .selectFrom("org_variant_role")
    .innerJoin("role", "role.id", "org_variant_role.role_id")
    .select(["org_variant_role.org_variant_id", "role.code as role_code"])
    .orderBy("role.code", "asc")
    .execute();
}
