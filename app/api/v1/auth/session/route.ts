import { getActor } from "@/auth/require-role";
import { json, route } from "@/shared/http";
import { UnauthorizedError } from "@/shared/errors";

/**
 * /api/v1/auth/session — who the caller is, or 401.
 *
 * Login itself is a form submission (a server action), not an API endpoint, so only the
 * session read is exposed here. This route previously existed only in the OpenAPI document,
 * which advertised an endpoint a client could call and receive 404.
 */

export const GET = route(async () => {
  const actor = await getActor();

  if (!actor) {
    throw new UnauthorizedError();
  }

  return json({
    userId: actor.id,
    email: actor.email,
    displayName: actor.displayName,
    roles: actor.roles,
  });
});
