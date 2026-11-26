"use server";

import { redirect } from "next/navigation";

import { authenticate } from "@/auth/config";
import { endSession, startSession } from "@/auth/session";

/**
 * Sign in with credentials.
 *
 * Credentials are verified in-process (Argon2id) and a signed cookie session is issued.
 * No third-party auth framework is involved, so a failure here has an honest cause.
 */
export async function loginAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    redirect("/login?error=empty");
  }

  const user = await authenticate(email, password);
  if (!user) {
    redirect("/login?error=invalid");
  }

  await startSession({
    uid: user.id,
    email: user.email,
    name: user.name,
    roles: user.roles,
  });

  redirect("/");
}

/** Sign out and return to the login screen. */
export async function logoutAction(): Promise<void> {
  await endSession();
  redirect("/login");
}
