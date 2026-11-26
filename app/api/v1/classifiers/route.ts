import { requireAuth, requireRole } from "@/auth/require-role";
import { createClassifier, listClassifierChildren } from "@/domain/objects/service";
import { createClassifierSchema } from "@/domain/normative/schemas";
import { intParam, json, readJson, route } from "@/shared/http";

/**
 * /api/v1/classifiers — the single open classifier of ТОР objects.
 *
 * Reads require any authenticated user; writes require a methodologist or admin
 * (deny-by-default, constitution Principle I).
 */

export const GET = route(async (request: Request) => {
  await requireAuth();

  const url = new URL(request.url);
  const parentId = intParam(url, "parentId");

  const items = await listClassifierChildren(parentId);
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  const actor = await requireRole("admin", "methodologist");
  const body = await readJson(request, createClassifierSchema);

  const created = await createClassifier({
    actorId: actor.id,
    parentId: body.parentId,
    code: body.code,
    name: body.name,
    kind: body.kind,
  });

  return json(created, 201);
});
