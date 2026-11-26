import { requireAuth, requireRole } from "@/auth/require-role";
import { createParameterDefSchema } from "@/domain/params/schemas";
import { createDefinition, listDefinitions } from "@/domain/params/service";
import { json, readJson, route } from "@/shared/http";

/**
 * /api/v1/parameters — parameter definitions of the ТОР classifier.
 *
 * Reading is open to any authenticated user; declaring a parameter changes what every
 * instance is measured against, so it belongs to the methodologist or administrator.
 */

export const GET = route(async () => {
  await requireAuth();

  const items = await listDefinitions();
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  await requireRole("admin", "methodologist");
  const body = await readJson(request, createParameterDefSchema);

  const created = await createDefinition(body);
  return json(created, 201);
});
