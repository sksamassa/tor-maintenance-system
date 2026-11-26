import { requireRole } from "@/auth/require-role";
import { issuePlan } from "@/domain/planning/service";
import { idSegment, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string }>;
}

/**
 * Issue a plan: resolve applicable normative works and freeze them.
 *
 * After this call the plan's work set is immutable, so a later normative change cannot
 * alter it (SC-004).
 */
export const POST = route(async (_request: Request, context: Context) => {
  const actor = await requireRole("admin", "planner");

  const { id } = await context.params;
  await issuePlan(actor.id, idSegment(id));

  return new Response(null, { status: 204 });
});
