"use server";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { transactions } from "@/lib/db/schema";
import { insideYear, splitTransactionIn } from "@/lib/dossier";
import { isTransactionAccount } from "@/lib/engine/accounts";
import { IGNORED_ACCOUNT } from "@/lib/engine/types";
import { centsField, euros, formObject, isoDate, mutate, type ActionResult } from "./common";

const accountField = z
  .string()
  .nullable()
  .refine((value) => value === null || value === IGNORED_ACCOUNT || isTransactionAccount(value), "Compte non proposé");

const manual = z.object({
  date: isoDate,
  label: z.string().trim().min(1, "Libellé obligatoire").max(200),
  amount: euros,
  direction: z.enum(["recette", "charge"]),
  account: z.string().transform((value) => value || null).pipe(accountField),
  note: z.string().trim().max(500).default(""),
  piece: z.string().trim().max(40).default(""),
});

export async function addTransaction(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const input = manual.parse(formObject(formData));
    const outside = insideYear(input.date, workspace.year.startDate, workspace.year.endDate);
    if (outside) return { ok: false, error: outside };
    const magnitude = Math.abs(input.amount);
    if (magnitude === 0) return { ok: false, error: "Montant nul" };
    await db.insert(transactions).values({
      fiscalYearId: workspace.year.id,
      date: input.date,
      label: input.label,
      amount: input.direction === "recette" ? magnitude : -magnitude,
      account: input.account,
      note: input.note,
      piece: input.piece,
      source: "manuel",
    });
    return { ok: true, message: "Transaction ajoutée" };
  });
}

const patch = z.object({
  id: z.number().int(),
  account: accountField.optional(),
  note: z.string().trim().max(500).optional(),
  label: z.string().trim().min(1).max(200).optional(),
});

export async function updateTransaction(value: z.input<typeof patch>): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const { id, ...changes } = patch.parse(value);
    await db
      .update(transactions)
      .set(changes)
      .where(and(eq(transactions.id, id), eq(transactions.fiscalYearId, workspace.year.id)));
  });
}

export async function deleteTransactions(ids: number[]): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const list = z.array(z.number().int()).min(1).parse(ids);
    await db.delete(transactions).where(and(inArray(transactions.id, list), eq(transactions.fiscalYearId, workspace.year.id)));
  });
}

const split = z.object({
  id: z.number().int(),
  parts: z
    .array(z.object({ label: z.string().trim().min(1).max(200), account: accountField, amount: centsField }))
    .min(2, "Au moins deux lignes")
    .max(12),
});

/** Ventile une ligne bancaire (échéance de prêt, facture groupée) en plusieurs comptes. */
export async function splitTransaction(value: z.input<typeof split>): Promise<ActionResult> {
  return mutate((db, workspace) => splitTransactionIn(db, workspace, split.parse(value)));
}

const imported = z.object({
  fileName: z.string().max(200),
  rows: z
    .array(z.object({ date: isoDate, label: z.string().trim().min(1).max(200), amount: centsField.refine((value) => value !== 0), account: accountField }))
    .min(1, "Aucune ligne à importer")
    .max(5000),
});

export async function importTransactions(value: z.input<typeof imported>): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const input = imported.parse(value);
    const outside = input.rows.find((row) => insideYear(row.date, workspace.year.startDate, workspace.year.endDate));
    if (outside) return { ok: false, error: `Ligne hors exercice : ${outside.date}` };
    const importId = `${new Date().toISOString().slice(0, 19)} ${input.fileName}`;
    await db.insert(transactions).values(
      input.rows.map((row) => ({ fiscalYearId: workspace.year.id, date: row.date, label: row.label, amount: row.amount, account: row.account, source: "csv", importId })),
    );
    return { ok: true, message: `${input.rows.length} lignes importées` };
  });
}
