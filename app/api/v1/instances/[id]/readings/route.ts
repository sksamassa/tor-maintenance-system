import { requireAuth } from "@/auth/require-role";
import { createReadingSchema } from "@/domain/params/schemas";
import { createReading, listInstanceReadings } from "@/domain/params/service";
import { ValidationError } from "@/shared/errors";
import { idSegment, json, readJson, route } from "@/shared/http";

/**
 * /api/v1/instances/{id}/readings — measurements of one equipment instance.
 *
 * A reading outside its declared range is stored with `in_tolerance: false` and the reason;
 * a value outside an enumeration is refused with 422. The distinction is the database's,
 * and this route reports it rather than re-deciding it.
 */

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, context: Context) => {
  await requireAuth();

  const params = await context.params;
  const instanceId = idSegment(params.id);

  const items = await listInstanceReadings(instanceId);
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request, context: Context) => {
  await requireAuth();

  const params = await context.params;
  const instanceId = idSegment(params.id);
  const body = await readJson(request, createReadingSchema);

  if (body.instanceId !== instanceId) {
    throw new ValidationError("Идентификатор экземпляра в пути и в теле не совпадают");
  }

  const created = await createReading(body);
  return json(created, 201);
});
