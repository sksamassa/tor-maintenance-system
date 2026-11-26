import { verify } from "@node-rs/argon2";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { getDb } from "@/db/client";
import type { RoleCode } from "@/shared/zod-primitives";

/**
 * Auth.js v5 configuration: credentials provider with Argon2id verification.
 *
 * Sessions are JWT-backed cookies named tor_session. Every privileged operation must
 * still call requireRole() server-side; the session only establishes identity.
 *
 * Role resolution: role assignments are introduced with the organization model
 * (Phase 6, T072 creates role/role_assignment). Until then the claim is empty, which
 * is fail-closed — no role means no privileged access.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  trustHost: true,
  providers: [
    Credentials({
      name: "Учётная запись",
      credentials: {
        email: { label: "Электронная почта", type: "email" },
        password: { label: "Пароль", type: "password" },
      },
      authorize: async (credentials) => {
        const email = typeof credentials?.email === "string" ? credentials.email : "";
        const password = typeof credentials?.password === "string" ? credentials.password : "";

        if (!email || !password) {
          return null;
        }

        const user = await getDb()
          .selectFrom("app_user")
          .select(["id", "email", "password_hash", "display_name", "is_active"])
          .where("email", "=", email.toLowerCase())
          .executeTakeFirst();

        if (!user || !user.is_active) {
          return null;
        }

        const passwordOk = await verify(user.password_hash, password);
        if (!passwordOk) {
          return null;
        }

        const roles: RoleCode[] = [];

        return {
          id: String(user.id),
          email: user.email,
          name: user.display_name,
          roles,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = String(user.id);
        token.roles = user.roles ?? [];
      }
      return token;
    },
    session({ session, token }) {
      session.user.roles = token.roles ?? [];
      return session;
    },
  },
});
