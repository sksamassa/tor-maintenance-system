import type { Actor } from "@/auth/require-role";
import type { RoleCode } from "@/shared/zod-primitives";

/**
 * Authentication helpers for route tests.
 *
 * Route handlers and server actions call `auth()` from "@/auth/config". A test that
 * needs an authenticated caller mocks that module, e.g.:
 *
 *   vi.mock("@/auth/config", () => ({
 *     auth: async () => ({ user: { id: 1, email: "a@b.c", name: "A", roles: ["planner"] } }),
 *   }));
 *
 * `actorWithRoles` builds the matching Actor so the guard and the mock cannot drift.
 */
export function actorWithRoles(...roles: RoleCode[]): Actor {
  return {
    id: 1,
    email: "test@example.com",
    displayName: "Тестовый пользователь",
    roles,
  };
}

/** Every role the application defines, for "may access anything" cases. */
export const ALL_ROLES: RoleCode[] = [
  "admin",
  "methodologist",
  "engineer",
  "planner",
  "executor",
];
