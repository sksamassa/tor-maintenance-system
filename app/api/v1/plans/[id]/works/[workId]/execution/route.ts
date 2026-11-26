import { requireRole } from "@/auth/require-role";
import { recordExecutionSchema } from "@/domain/planning/schemas";
import { recordExecution } from "@/domain/planning/service";
import { idSegment, json, readJson, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string; workId: string }>;
}

/**
 * Record actual execution of a planned work: date, performer and consumed resources.
 *
 * Marks the work done in the same transaction (FR-017, FR-020).
 */
export const POST = route(async (request: Request, context: Context) => {
  const actor = await requireRole("admin", "planner", "engineer", "executor");

  const { id, workId } = await context.params;
  const body = await readJson(request, recordExecutionSchema);

  const execution = await recordExecution({
    actorId: actor.id,
    planWorkId: idSegment(workId),
    executedAt: new Date(body.executedAt),
    note: body.note,
    consumption: body.consumption.map((item) => ({
      resourceTypeId: item.resourceTypeId,
      quantity: item.quantity,
    })),
  });

  idSegment(id);

  return json(execution, 201);
});
