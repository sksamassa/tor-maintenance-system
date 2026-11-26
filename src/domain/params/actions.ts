"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/auth/require-role";
import { createParameterConstraintSchema } from "@/domain/params/schemas";
import { createParameterConstraint, createDefinition } from "@/domain/params/service";
import { createParameterDefSchema } from "@/domain/params/schemas";
import { userMessage } from "@/shared/errors";

/**
 * Parameter control actions.
 *
 * Both forms report the database's own refusal message: a constraint that contradicts the
 * parameter's type, or a duplicate code, is something the methodologist must be able to see
 * rather than guess at.
 */

const PATH = "/parameters";

export async function createParameterAction(formData: FormData): Promise<void> {
  await requireRole("admin", "methodologist");

  const parsed = createParameterDefSchema.safeParse({
    classifierId: formData.get("classifierId"),
    code: formData.get("code"),
    name: formData.get("name"),
    unit: formData.get("unit") || null,
    valueType: formData.get("valueType"),
    isRequired: formData.get("isRequired") === "on",
  });

  if (!parsed.success) {
    redirect(`${PATH}?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Некорректные данные")}`);
  }

  try {
    await createDefinition(parsed.data);
  } catch (error) {
    redirect(`${PATH}?error=${encodeURIComponent(userMessage(error, "Операция отклонена"))}`);
  }

  revalidatePath(PATH);
  redirect(`${PATH}?created=1`);
}

export async function createParameterConstraintAction(formData: FormData): Promise<void> {
  await requireRole("admin", "methodologist");

  const rawEnum = String(formData.get("enumValues") ?? "").trim();
  const parsed = createParameterConstraintSchema.safeParse({
    parameterDefId: formData.get("parameterDefId"),
    kind: formData.get("kind"),
    minValue: formData.get("minValue") || null,
    maxValue: formData.get("maxValue") || null,
    enumValues: rawEnum === "" ? null : rawEnum.split(",").map((item) => item.trim()),
    toleranceValue: formData.get("toleranceValue") || null,
  });

  if (!parsed.success) {
    redirect(`${PATH}?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Некорректные данные")}`);
  }

  try {
    await createParameterConstraint(parsed.data);
  } catch (error) {
    redirect(`${PATH}?error=${encodeURIComponent(userMessage(error, "Операция отклонена"))}`);
  }

  revalidatePath(PATH);
  redirect(`${PATH}?constraint=1`);
}
