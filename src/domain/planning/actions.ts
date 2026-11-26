"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/auth/require-role";
import { createPlanSchema } from "@/domain/planning/schemas";
import { createPlan, issuePlan, recordExecution } from "@/domain/planning/service";
import { userMessage } from "@/shared/errors";

/**
 * Generate a maintenance plan and issue it.
 *
 * Two steps in one action: create the draft, then call the database procedure that
 * resolves the applicable normative works and freezes them. Issuing immediately is the
 * common case; a draft can still be created through the API for staged review.
 */
export async function generatePlanAction(formData: FormData): Promise<void> {
  const actor = await requireRole("admin", "planner");

  const parsed = createPlanSchema.safeParse({
    instanceId: formData.get("instanceId"),
    periodStart: formData.get("periodStart"),
    periodEnd: formData.get("periodEnd"),
  });

  if (!parsed.success) {
    redirect("/plans?error=invalid");
  }

  // Creating and issuing are separate steps: `issue_plan` resolves the applicable works
  // and freezes them. If issuing fails after creation succeeded, a draft plan remains —
  // so the identifier is carried into the error message instead of being swallowed.
  let created: { id: number } | undefined;

  try {
    created = await createPlan({ actorId: actor.id, ...parsed.data });
    await issuePlan(actor.id, created.id);
  } catch (error) {
    const message = userMessage(error, "Операция отклонена");
    const draft = created ? `&draft=${created.id}` : "";
    redirect(`/plans?error=${encodeURIComponent(message)}${draft}`);
  }

  revalidatePath("/plans");
  redirect("/plans?created=1");
}

/**
 * Record that a planned work was performed.
 *
 * Consumption is optional here: the accounting record (date, performer, status change)
 * is the minimum, and resource quantities can be added when they are known.
 */
export async function recordExecutionAction(formData: FormData): Promise<void> {
  const actor = await requireRole("admin", "planner", "engineer", "executor");

  const planWorkId = Number(formData.get("planWorkId"));
  if (!Number.isInteger(planWorkId) || planWorkId <= 0) {
    redirect("/plans?error=invalid");
  }

  const executedRaw = String(formData.get("executedAt") ?? "").trim();
  if (!executedRaw) {
    redirect("/plans?error=invalid");
  }

  const note = String(formData.get("note") ?? "").trim();

  try {
    await recordExecution({
      actorId: actor.id,
      planWorkId,
      executedAt: new Date(executedRaw),
      note: note === "" ? null : note,
      consumption: [],
    });
  } catch (error) {
    redirect(`/plans?error=${encodeURIComponent(userMessage(error, "Операция отклонена"))}`);
  }

  revalidatePath("/plans");
  redirect("/plans?created=1");
}
