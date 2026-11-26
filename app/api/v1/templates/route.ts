import { requireAuth, requireRole } from "@/auth/require-role";
import { createTemplateSchema } from "@/domain/normative/schemas";
import { createTemplate, listTemplatesByModel } from "@/domain/normative/service";
import { ValidationError } from "@/shared/errors";
import { intParam, json, readJson, route } from "@/shared/http";

/**
 * /api/v1/templates — maintenance templates (route technology) of the normative base.
 */

export const GET = route(async (request: Request) => {
  await requireAuth();

  const url = new URL(request.url);
  const classifierId = intParam(url, "classifierId");
  if (classifierId === undefined) {
    throw new ValidationError("Требуется параметр classifierId");
  }

  const items = await listTemplatesByModel(classifierId);
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  const actor = await requireRole("admin", "methodologist");
  const body = await readJson(request, createTemplateSchema);

  const created = await createTemplate({
    actorId: actor.id,
    targetKind: body.targetKind,
    classifierId: body.classifierId,
    componentRef: body.componentRef,
    name: body.name,
    validFrom: body.validFrom,
    validTo: body.validTo,
  });

  return json(created, 201);
});
