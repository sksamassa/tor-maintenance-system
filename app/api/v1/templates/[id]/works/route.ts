import { requireAuth, requireRole } from "@/auth/require-role";
import { appendTemplateWorkSchema } from "@/domain/normative/schemas";
import { appendTemplateWork, listTemplateWorks } from "@/domain/normative/service";
import { idSegment, json, readJson, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string }>;
}

/** Works of a template, ordered by their explicit `seq`. */
export const GET = route(async (_request: Request, context: Context) => {
  await requireAuth();

  const { id } = await context.params;
  const items = await listTemplateWorks(idSegment(id));

  return json({ items, nextCursor: null });
});

/**
 * Append a work at the end of the template.
 *
 * The position is assigned server-side from the current maximum, so the client never
 * chooses `seq` and two appends cannot collide.
 */
export const POST = route(async (request: Request, context: Context) => {
  const actor = await requireRole("admin", "methodologist");

  const { id } = await context.params;
  const body = await readJson(request, appendTemplateWorkSchema);

  const created = await appendTemplateWork({
    actorId: actor.id,
    templateId: idSegment(id),
    workTypeId: body.workTypeId,
    intervalDays: body.intervalDays,
    durationHours: body.durationHours,
    note: body.note,
  });

  return json(created, 201);
});
