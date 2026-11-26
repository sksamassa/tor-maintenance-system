import { requireRole } from "@/auth/require-role";
import { addResourceSchema } from "@/domain/normative/schemas";
import { addTemplateWorkResource } from "@/domain/normative/service";
import { idSegment, json, readJson, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string; workId: string }>;
}

/** Declare a required resource for one work of a template (FR-006). */
export const POST = route(async (request: Request, context: Context) => {
  const actor = await requireRole("admin", "methodologist");

  const { id, workId } = await context.params;
  const body = await readJson(request, addResourceSchema);

  const created = await addTemplateWorkResource({
    actorId: actor.id,
    templateWorkId: idSegment(workId),
    resourceTypeId: body.resourceTypeId,
    quantity: body.quantity,
  });

  // `id` is validated for a clear 400 on a malformed path, even though the resource is
  // keyed by the work id.
  idSegment(id);

  return json(created, 201);
});
