import { requireAuth } from "@/auth/require-role";
import { listOrgVariants } from "@/domain/org/service";
import { json, route } from "@/shared/http";

/**
 * /api/v1/org-variants — the work-organisation variants available for adoption.
 *
 * Variants were reachable from the organization page but had no endpoint, so a client could
 * not read them and the contract test had nothing to check. This route closes that gap; the
 * list is read-only because a variant is defined by the organisation, not created through the
 * API in this scope.
 */

export const GET = route(async () => {
  await requireAuth();

  const items = await listOrgVariants();
  return json({ items, nextCursor: null });
});
