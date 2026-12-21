/** Écritures du dossier partagées par les server actions et le connecteur MCP. */
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { transactions } from "@/lib/db/schema";
import type { Cents } from "@/lib/engine/money";
import type { Workspace } from "@/lib/workspace";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

export function insideYear(date: string, start: string, end: string): string | null {
  return date < start || date > end ? `La date doit être dans l'exercice (${start.slice(8)}/${start.slice(5, 7)} au ${end.slice(8)}/${end.slice(5, 7)}/${end.slice(0, 4)}).` : null;
}

export function assetSlug(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24) || "immo"
  );
}

export function uniqueKey(base: string, taken: Set<string>): string {
  let key = base;
  for (let index = 2; taken.has(key); index += 1) key = `${base}_${index}`;
  taken.add(key);
  return key;
}

export interface SplitPart {
  label: string;
  account: string | null;
  amount: Cents;
}

/** Ventile une ligne bancaire (échéance de prêt, facture groupée) en plusieurs comptes. */
export async function splitTransactionIn(db: Database, workspace: Workspace, input: { id: number; parts: SplitPart[] }): Promise<ActionResult> {
  const [original] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, input.id), eq(transactions.fiscalYearId, workspace.year.id)));
  if (!original) return { ok: false, error: "Transaction introuvable" };
  const source = original.sourceAmount ?? original.amount;
  const total = input.parts.reduce((acc, part) => acc + part.amount, 0);
  if (original.groupId === null && total !== original.amount) return { ok: false, error: "La somme des lignes doit égaler le montant d'origine." };
  if (input.parts.some((part) => part.amount === 0)) return { ok: false, error: "Ligne à zéro" };
  const groupId = original.groupId ?? `V${original.id}`;
  const siblings = original.groupId
    ? await db.select().from(transactions).where(and(eq(transactions.groupId, original.groupId), eq(transactions.fiscalYearId, workspace.year.id)))
    : [original];
  if (original.groupId && total !== source) return { ok: false, error: "La somme des lignes doit égaler le montant d'origine." };
  await db.transaction(async (tx) => {
    await tx.delete(transactions).where(inArray(transactions.id, siblings.map((item) => item.id)));
    await tx.insert(transactions).values(
      input.parts.map((part) => ({
        fiscalYearId: workspace.year.id,
        date: original.date,
        label: part.label,
        amount: part.amount,
        account: part.account,
        note: original.note,
        piece: original.piece,
        source: "ventilation",
        importId: original.importId,
        groupId,
        sourceAmount: source,
      })),
    );
  });
  return { ok: true, message: "Ligne ventilée" };
}
