import { requireAuth } from "@/auth/require-role";
import { getPlan, listPlanWorks } from "@/domain/planning/service";
import { idSegment, json, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string }>;
}

/** A plan with its frozen works, ordered by sequence. */
export const GET = route(async (_request: Request, context: Context) => {
  await requireAuth();

  const { id } = await context.params;
  const planId = idSegment(id);

  const plan = await getPlan(planId);
  const works = await listPlanWorks(planId);

  return json({ plan, works });
});
