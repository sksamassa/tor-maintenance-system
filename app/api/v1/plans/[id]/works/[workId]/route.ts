import { requireRole } from "@/auth/require-role";
import { updatePlanWorkSchema } from "@/domain/planning/schemas";
import { updatePlanWork } from "@/domain/planning/service";
import { idSegment, json, readJson, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string; workId: string }>;
}

/** Record a deviation from plan: defer, cancel, or correct the due date (FR-018). */
export const PATCH = route(async (request: Request, context: Context) => {
  const actor = await requireRole("admin", "planner", "engineer");

  const { id, workId } = await context.params;
  const body = await readJson(request, updatePlanWorkSchema);

  const updated = await updatePlanWork({
    actorId: actor.id,
    planWorkId: idSegment(workId),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.deviationReason !== undefined ? { deviationReason: body.deviationReason } : {}),
    ...(body.dueDate !== undefined ? { dueDate: body.dueDate } : {}),
  });

  // The path's plan id is validated for a clear 400 even though the work identifies itself.
  idSegment(id);

  return json(updated);
});
