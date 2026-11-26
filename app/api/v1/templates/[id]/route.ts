import { requireAuth, requireRole } from "@/auth/require-role";
import { updateTemplateSchema } from "@/domain/normative/schemas";
import {
  getTemplate,
  listTemplateResources,
  listTemplateWorks,
  updateTemplate,
} from "@/domain/normative/service";
import { NotFoundError } from "@/shared/errors";
import { idSegment, json, readJson, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string }>;
}

/** A template with its ordered works and their declared resources. */
export const GET = route(async (_request: Request, context: Context) => {
  await requireAuth();

  const { id } = await context.params;
  const templateId = idSegment(id);

  const template = await getTemplate(templateId);
  if (!template) {
    throw new NotFoundError("Шаблон ТОР", templateId);
  }

  const [works, resources] = await Promise.all([
    listTemplateWorks(templateId),
    listTemplateResources(templateId),
  ]);

  return json({ template, works, resources });
});

export const PATCH = route(async (request: Request, context: Context) => {
  const actor = await requireRole("admin", "methodologist");

  const { id } = await context.params;
  const body = await readJson(request, updateTemplateSchema);

  const updated = await updateTemplate({
    actorId: actor.id,
    id: idSegment(id),
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.validTo !== undefined ? { validTo: body.validTo } : {}),
  });

  return json(updated);
});
