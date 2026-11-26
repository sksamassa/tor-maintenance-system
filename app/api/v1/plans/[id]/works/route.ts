import { requireRole } from "@/auth/require-role";
import { addEmergencyWorkSchema } from "@/domain/planning/schemas";
import { addEmergencyWork } from "@/domain/planning/service";
import { idSegment, json, readJson, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string }>;
}

/**
 * Add an unplanned repair to a plan (FR-019).
 *
 * Allowed even on an issued plan, and it never touches the template: the row is marked
 * `created_outside_template`, which is the flag the freeze trigger inspects.
 */
export const POST = route(async (request: Request, context: Context) => {
  const actor = await requireRole("admin", "planner", "engineer");

  const { id } = await context.params;
  const body = await readJson(request, addEmergencyWorkSchema);

  const created = await addEmergencyWork({
    actorId: actor.id,
    planId: idSegment(id),
    workTypeId: body.workTypeId,
    note: body.note,
  });

  return json(created, 201);
});
