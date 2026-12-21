import "server-only";
import { cookies } from "next/headers";
import { authConfig, SESSION_COOKIE, verifySession } from "./session";

export class AuthError extends Error {}

/** Garde des actions serveur et des routes d'export, en plus du proxy. */
export async function requireUser(): Promise<void> {
  const config = authConfig();
  if (config.mode === "open") return;
  if (config.mode === "misconfigured") throw new AuthError("Configuration incomplète.");
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await verifySession(token, config))) throw new AuthError("Session expirée.");
}
