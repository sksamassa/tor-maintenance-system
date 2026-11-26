import { requireAuth, requireRole } from "@/auth/require-role";
import { createParameterConstraintSchema } from "@/domain/params/schemas";
import { createParameterConstraint, listConstraintsFor } from "@/domain/params/service";
import { ValidationError } from "@/shared/errors";
import { intParam, json, readJson, route } from "@/shared/http";

/**
 * /api/v1/parameter-constraints — limits on parameter values.
 *
 * A constraint takes effect for every subsequent measurement, because the reading trigger
 * reads these rows. Changing them is normative work: it changes what counts as acceptable
 * for equipment already in service.
 */

export const GET = route(async (request: Request) => {
  await requireAuth();

  const url = new URL(request.url);
  const parameterDefId = intParam(url, "parameterDefId");
  if (parameterDefId === undefined) {
    throw new ValidationError("Требуется параметр parameterDefId");
  }

  const items = await listConstraintsFor(parameterDefId);
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  await requireRole("admin", "methodologist");
  const body = await readJson(request, createParameterConstraintSchema);

  const created = await createParameterConstraint(body);
  return json(created, 201);
});
