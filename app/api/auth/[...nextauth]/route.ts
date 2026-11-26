import { handlers } from "@/auth/config";

/**
 * Auth.js route handlers (sign-in, sign-out, session, callbacks).
 *
 * Required by the credentials provider; the application's own contract lives under
 * /api/v1 (see app/api/openapi.json).
 */
export const { GET, POST } = handlers;
