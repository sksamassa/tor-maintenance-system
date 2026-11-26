import { requireAuth, requireRole } from "@/auth/require-role";
import { createPlanSchema } from "@/domain/planning/schemas";
import { createPlan, listPlansByInstance } from "@/domain/planning/service";
import { ValidationError } from "@/shared/errors";
import { intParam, json, readJson, route } from "@/shared/http";

/**
 * /api/v1/plans — maintenance plans for one equipment instance.
 *
 * Building a plan is a planner's task; reading is open to any authenticated user.
 */

export const GET = route(async (request: Request) => {
  await requireAuth();

  const url = new URL(request.url);
  const instanceId = intParam(url, "instanceId");
  if (instanceId === undefined) {
    throw new ValidationError("Требуется параметр instanceId");
  }

  const items = await listPlansByInstance(instanceId);
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  const actor = await requireRole("admin", "planner");
  const body = await readJson(request, createPlanSchema);

  const created = await createPlan({
    actorId: actor.id,
    instanceId: body.instanceId,
    periodStart: body.periodStart,
    periodEnd: body.periodEnd,
  });

  return json(created, 201);
});
