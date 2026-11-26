"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/auth/require-role";
import { createPlanSchema } from "@/domain/planning/schemas";
import { createPlan, issuePlan } from "@/domain/planning/service";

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

  try {
    const plan = await createPlan({ actorId: actor.id, ...parsed.data });
    await issuePlan(actor.id, plan.id);
  } catch {
    redirect("/plans?error=rejected");
  }

  revalidatePath("/plans");
  redirect("/plans?created=1");
}
