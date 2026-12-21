"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyPassword } from "@/lib/auth/password";
import { authConfig, SESSION_COOKIE, SESSION_DAYS, signSession } from "@/lib/auth/session";

export async function login(
  _: { error: string; email: string } | null,
  formData: FormData,
): Promise<{ error: string; email: string }> {
  const config = authConfig();
  if (config.mode !== "enforced") redirect("/");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const passwordOk = password.length > 0 && (await verifyPassword(password, config.passwordHash));
  if (!passwordOk || email !== config.email) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return { error: "Identifiants incorrects.", email };
  }
  (await cookies()).set(SESSION_COOKIE, await signSession(config.email, config.secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  const next = String(formData.get("suite") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/connexion");
}
