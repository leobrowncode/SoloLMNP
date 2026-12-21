"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/server";
import { authConfig } from "@/lib/auth/session";
import { checkAuthorize, errorRedirect, issueCode } from "@/lib/mcp/oauth";
import { requestOrigin } from "@/lib/mcp/origin";
import { formObject } from "./common";

/** Réponse de l'écran de consentement : code d'autorisation ou refus, renvoyé au client MCP. */
export async function answerAuthorization(formData: FormData): Promise<void> {
  await requireUser();
  const { decision, ...params } = formObject(formData);
  const config = authConfig();
  const check = await checkAuthorize(params, await requestOrigin(), config);
  if (!check.ok) {
    if (check.redirect) redirect(check.redirect);
    throw new Error(check.error.error_description);
  }
  if (decision !== "autoriser") {
    redirect(errorRedirect(check.request.redirectUri, { error: "access_denied", error_description: "Accès refusé." }, check.request.state));
  }
  redirect(await issueCode(check.request, config));
}
