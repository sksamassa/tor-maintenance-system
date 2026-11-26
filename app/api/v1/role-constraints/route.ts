import { requireAuth, requireRole } from "@/auth/require-role";
import { createRoleConstraintSchema } from "@/domain/org/schemas";
import { createConstraint, listConstraints } from "@/domain/org/service";
import { json, readJson, route } from "@/shared/http";

/**
 * /api/v1/role-constraints — limits on who may hold a role.
 *
 * Reading is open to any authenticated user; changing the rules is an administrator's
 * decision, because a constraint silently widens or narrows everyone's access.
 */

export const GET = route(async () => {
  await requireAuth();

  const items = await listConstraints();
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  await requireRole("admin", "methodologist");
  const body = await readJson(request, createRoleConstraintSchema);

  const created = await createConstraint(body);
  return json(created, 201);
});
