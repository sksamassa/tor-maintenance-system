import { requireAuth, requireRole } from "@/auth/require-role";
import { createFaultTypeSchema } from "@/domain/params/schemas";
import { createFaultType, listFaultTypeOptions } from "@/domain/params/service";
import { json, readJson, route } from "@/shared/http";

/**
 * /api/v1/fault-types — the fault catalogue.
 *
 * Reading is open to any authenticated user; editing the catalogue is normative work.
 */

export const GET = route(async () => {
  await requireAuth();

  const items = await listFaultTypeOptions();
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  await requireRole("admin", "methodologist");
  const body = await readJson(request, createFaultTypeSchema);

  const created = await createFaultType(body);
  return json(created, 201);
});
