import { requireRole } from "@/auth/require-role";
import { closePlan } from "@/domain/planning/service";
import { idSegment, json, route } from "@/shared/http";

interface Context {
  params: Promise<{ id: string }>;
}

/**
 * Close an issued plan.
 *
 * Refused while any work is still open, so "closed" always means the period was
 * accounted for.
 */
export const POST = route(async (_request: Request, context: Context) => {
  const actor = await requireRole("admin", "planner");

  const { id } = await context.params;
  const closed = await closePlan(actor.id, idSegment(id));

  return json(closed);
});
