import { requireRole } from "@/auth/require-role";
import { updateWorkTypeSchema } from "@/domain/normative/schemas";
import { deactivateWorkType, deleteWorkType } from "@/domain/normative/service";
import { idSegment, json, readJson, route } from "@/shared/http";
import * as repo from "@/db/repositories/work-type.repository";
import { getDb } from "@/db/client";
import { NotFoundError } from "@/shared/errors";

interface Context {
  params: Promise<{ id: string }>;
}

/** Deactivate rather than delete: history stays intact and templates keep resolving. */
export const PATCH = route(async (request: Request, context: Context) => {
  const actor = await requireRole("admin", "methodologist");

  const { id } = await context.params;
  const workTypeId = idSegment(id);
  const body = await readJson(request, updateWorkTypeSchema);

  if (body.isActive === false) {
    return json(await deactivateWorkType({ actorId: actor.id, id: workTypeId }));
  }

  const existing = await repo.getById(getDb(), workTypeId);
  if (!existing) {
    throw new NotFoundError("Вид работ", workTypeId);
  }

  const updated = await repo.update(getDb(), workTypeId, {
    ...(body.name !== undefined ? { name: body.name } : {}),
  });
  return json(updated);
});

/** Refused with 409 while referenced, per FR-009. */
export const DELETE = route(async (_request: Request, context: Context) => {
  const actor = await requireRole("admin", "methodologist");

  const { id } = await context.params;
  await deleteWorkType({ actorId: actor.id, id: idSegment(id) });

  return new Response(null, { status: 204 });
});
