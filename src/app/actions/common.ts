import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthError, requireUser } from "@/lib/auth/server";
import { getDb, type Database } from "@/lib/db/client";
import type { ActionResult } from "@/lib/dossier";
import { isISODate } from "@/lib/engine/dates";
import { parseAmount } from "@/lib/engine/money";
import { getWorkspace, type Workspace } from "@/lib/workspace";

export type { ActionResult } from "@/lib/dossier";

export const isoDate = z.string().refine(isISODate, "Date invalide");
export const centsField = z.number().int().safe();
export const euros = z
  .string()
  .transform((value, context) => {
    const cents = parseAmount(value);
    if (cents === null) {
      context.addIssue({ code: "custom", message: "Montant invalide" });
      return z.NEVER;
    }
    return cents;
  });
export const optionalEuros = z.string().transform((value, context) => {
  if (!value.trim()) return 0;
  const cents = parseAmount(value);
  if (cents === null) {
    context.addIssue({ code: "custom", message: "Montant invalide" });
    return z.NEVER;
  }
  return cents;
});

export function formObject(formData: FormData): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") result[key] = value;
  return result;
}

export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue ? issue.message : "Saisie invalide";
}

/** Authentifie, charge l'espace de travail et rafraîchit tous les écrans après l'écriture. */
export async function mutate(run: (db: Database, workspace: Workspace) => Promise<ActionResult | void>): Promise<ActionResult> {
  try {
    await requireUser();
    const workspace = await getWorkspace();
    if (!workspace) return { ok: false, error: "Aucun dossier." };
    const result = await run(await getDb(), workspace);
    revalidatePath("/", "layout");
    return result ?? { ok: true };
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, error: error.message };
    if (error instanceof z.ZodError) return { ok: false, error: firstIssue(error) };
    console.error(error);
    return { ok: false, error: "Enregistrement impossible." };
  }
}
