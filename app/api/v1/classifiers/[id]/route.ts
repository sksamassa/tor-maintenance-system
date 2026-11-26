import { requireAuth, requireRole } from "@/auth/require-role";
import {
  listClassifierSubtree,
  updateClassifier,
} from "@/domain/objects/service";
import { updateClassifierSchema } from "@/domain/normative/schemas";
import { NotFoundError } from "@/shared/errors";
import { idSegment, json, readJson, route } from "@/shared/http";
import * as repo from "@/db/repositories/classifier.repository";
import { getDb } from "@/db/client";

interface Context {
  params: Promise<{ id: string }>;
}

export const GET = route(async (_request: Request, context: Context) => {
  await requireAuth();

  const { id } = await context.params;
  const nodeId = idSegment(id);

  const node = await repo.getById(getDb(), nodeId);
  if (!node) {
    throw new NotFoundError("Узел классификатора", nodeId);
  }

  const subtree = await listClassifierSubtree(nodeId);
  return json({ node, subtree });
});

export const PATCH = route(async (request: Request, context: Context) => {
  const actor = await requireRole("admin", "methodologist");

  const { id } = await context.params;
  const body = await readJson(request, updateClassifierSchema);

  const updated = await updateClassifier({
    actorId: actor.id,
    id: idSegment(id),
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
  });

  return json(updated);
});
