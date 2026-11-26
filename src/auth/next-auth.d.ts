import "next-auth";
import "next-auth/jwt";

import type { RoleCode } from "@/shared/zod-primitives";

/**
 * Auth.js type augmentation.
 *
 * Only `roles` is added. The session user's `id` is deliberately left as Auth.js's
 * own `string` — redeclaring it as `number` here would intersect with the library
 * type and collapse to `never`. The database id is carried in the JWT as a string and
 * converted to a number by getActor().
 */
declare module "next-auth" {
  interface User {
    roles?: RoleCode[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
    roles?: RoleCode[];
  }
}
