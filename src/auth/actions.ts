"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";

import { signIn, signOut } from "@/auth/config";

/**
 * Sign in with credentials.
 *
 * Auth.js signals success by throwing a redirect, so only AuthError is intercepted;
 * rethrowing everything else keeps that redirect working.
 */
export async function loginAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  try {
    await signIn("credentials", { email, password, redirectTo: "/" });
  } catch (error) {
    if (error instanceof AuthError) {
      redirect("/login?error=invalid");
    }
    throw error;
  }
}

/** Sign out and return to the login screen. */
export async function logoutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
