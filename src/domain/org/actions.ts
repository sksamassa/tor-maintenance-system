"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/auth/require-role";
import { createRoleAssignmentSchema, createRoleConstraintSchema } from "@/domain/org/schemas";
import { ValidationError } from "@/shared/errors";
import { createAssignment, createConstraint, deleteConstraint } from "@/domain/org/service";

/**
 * Organization model actions.
 *
 * A refusal by the database validator is surfaced back to the page with its message
 * intact: "нарушает ограничение 7 (роль engineer)" tells the administrator which rule they
 * hit, whereas a generic "не удалось" only tells them to guess.
 */

const ROLES_PATH = "/settings/roles";

function failMessage(error: unknown): string {
  if (error instanceof ValidationError) {
    return error.message;
  }
  return "Операция отклонена";
}

export async function createConstraintAction(formData: FormData): Promise<void> {
  await requireRole("admin", "methodologist");

  const parsed = createRoleConstraintSchema.safeParse({
    roleId: formData.get("roleId"),
    scopeKind: formData.get("scopeKind") || "work_class",
    scopeId: formData.get("scopeId") || null,
    expression: formData.get("expression"),
  });

  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? "Некорректные данные";
    redirect(`${ROLES_PATH}?error=${encodeURIComponent(issue)}`);
  }

  try {
    await createConstraint(parsed.data);
  } catch (error) {
    redirect(`${ROLES_PATH}?error=${encodeURIComponent(failMessage(error))}`);
  }

  revalidatePath(ROLES_PATH);
  redirect(`${ROLES_PATH}?constraint=1`);
}

export async function deleteConstraintAction(formData: FormData): Promise<void> {
  await requireRole("admin");

  const id = Number(formData.get("constraintId"));
  if (!Number.isInteger(id) || id <= 0) {
    redirect(`${ROLES_PATH}?error=${encodeURIComponent("Некорректный идентификатор")}`);
  }

  await deleteConstraint(id);
  revalidatePath(ROLES_PATH);
  redirect(`${ROLES_PATH}?removed=1`);
}

export async function assignRoleAction(formData: FormData): Promise<void> {
  await requireRole("admin");

  const parsed = createRoleAssignmentSchema.safeParse({
    roleId: formData.get("roleId"),
    userId: formData.get("userId"),
    scopeKind: formData.get("scopeKind") || "work_class",
    scopeId: formData.get("scopeId") || null,
  });

  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? "Некорректные данные";
    redirect(`${ROLES_PATH}?error=${encodeURIComponent(issue)}`);
  }

  try {
    await createAssignment(parsed.data);
  } catch (error) {
    // The validator names the constraint, so the administrator learns the reason.
    redirect(`${ROLES_PATH}?error=${encodeURIComponent(failMessage(error))}`);
  }

  revalidatePath(ROLES_PATH);
  redirect(`${ROLES_PATH}?assigned=1`);
}
