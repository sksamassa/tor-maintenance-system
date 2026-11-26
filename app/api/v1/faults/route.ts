import { requireAuth } from "@/auth/require-role";
import { createFaultSchema } from "@/domain/params/schemas";
import { createFault, listInstanceFaults } from "@/domain/params/service";
import { ValidationError } from "@/shared/errors";
import { intParam, json, readJson, route } from "@/shared/http";

/**
 * /api/v1/faults — recorded faults.
 *
 * Filtered by instance: a fault belongs to one piece of equipment, and listing the whole
 * table is never what a caller wants. Recording is open to engineers and executors, who
 * are the people who observe faults during work.
 */

export const GET = route(async (request: Request) => {
  await requireAuth();

  const url = new URL(request.url);
  const instanceId = intParam(url, "instanceId");
  if (instanceId === undefined) {
    throw new ValidationError("Требуется параметр instanceId");
  }

  const items = await listInstanceFaults(instanceId);
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  await requireAuth();
  const body = await readJson(request, createFaultSchema);

  const created = await createFault(body);
  return json(created, 201);
});
