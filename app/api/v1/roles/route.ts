import { requireAuth } from "@/auth/require-role";
import { listRolesWithHolders } from "@/domain/org/service";
import { json, route } from "@/shared/http";

/** /api/v1/roles — roles with their current holders. */

export const GET = route(async () => {
  await requireAuth();

  const items = await listRolesWithHolders();
  return json({ items, nextCursor: null });
});
