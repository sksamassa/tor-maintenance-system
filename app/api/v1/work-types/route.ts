import { requireAuth, requireRole } from "@/auth/require-role";
import { createWorkType, listWorkTypes } from "@/domain/normative/service";
import { createWorkTypeSchema } from "@/domain/normative/schemas";
import { json, readJson, route } from "@/shared/http";

/**
 * /api/v1/work-types — the open classifier of ТОиР work types.
 *
 * Deletion is refused with 409 when a template references the work type (FR-009);
 * deactivation is the supported alternative and lives on /work-types/{id}.
 */

export const GET = route(async () => {
  await requireAuth();

  const items = await listWorkTypes();
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  const actor = await requireRole("admin", "methodologist");
  const body = await readJson(request, createWorkTypeSchema);

  const created = await createWorkType({
    actorId: actor.id,
    parentId: body.parentId,
    code: body.code,
    name: body.name,
  });

  return json(created, 201);
});
