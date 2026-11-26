import { requireAuth, requireRole } from "@/auth/require-role";
import { createRoleAssignmentSchema } from "@/domain/org/schemas";
import { createAssignment, listAssignments } from "@/domain/org/service";
import { json, readJson, route } from "@/shared/http";

/**
 * /api/v1/role-assignments — who holds which role, and where.
 *
 * Creating an assignment runs the database validator; a refusal comes back as 400 with
 * the violated constraint named, so the caller learns which rule they hit rather than
 * just that the request failed.
 */

export const GET = route(async () => {
  await requireAuth();

  const items = await listAssignments();
  return json({ items, nextCursor: null });
});

export const POST = route(async (request: Request) => {
  await requireRole("admin");

  const body = await readJson(request, createRoleAssignmentSchema);
  const created = await createAssignment(body);

  return json(created, 201);
});
