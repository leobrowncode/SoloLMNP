"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/server";
import { getDb } from "@/lib/db/client";
import { carryforwards, categoryRules, fiscalYears, properties } from "@/lib/db/schema";
import { isTransactionAccount } from "@/lib/engine/accounts";
import { computeYear } from "@/lib/engine/build";
import { addDays, addMonths } from "@/lib/engine/dates";
import { siretValid } from "@/lib/engine/siren";
import { getProperty, toYearInput, YEAR_COOKIE } from "@/lib/workspace";
import { centsField, firstIssue, formObject, isoDate, mutate, optionalEuros, type ActionResult } from "./common";

const propertyForm = z.object({
  name: z.string().trim().min(1, "Nom obligatoire").max(120),
  address: z.string().trim().max(200).default(""),
  city: z.string().trim().max(120).default(""),
  siret: z
    .string()
    .transform((value) => value.replace(/\s/g, ""))
    .refine((value) => value === "" || siretValid(value), "SIRET invalide (14 chiffres, clé de Luhn)"),
  activityStart: isoDate,
});

export async function saveProperty(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const input = propertyForm.parse(formObject(formData));
    await db.update(properties).set({ ...input, updatedAt: new Date() }).where(eq(properties.id, workspace.property.id));
    return { ok: true, message: "Bien enregistré" };
  });
}

const yearForm = z.object({
  startDate: isoDate,
  endDate: isoDate,
  openingBank: optionalEuros,
  openingLoan: optionalEuros,
  openingDeposits: optionalEuros,
});

export async function saveYear(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const input = yearForm.parse(formObject(formData));
    if (input.startDate > input.endDate) return { ok: false, error: "Dates inversées" };
    if (addDays(addMonths(input.startDate, 12), -1) < input.endDate) return { ok: false, error: "Un exercice dure au plus 12 mois" };
    if (input.openingLoan < 0 || input.openingDeposits < 0) return { ok: false, error: "Montant négatif" };
    await db
      .update(fiscalYears)
      .set({ ...input, year: Number(input.endDate.slice(0, 4)), updatedAt: new Date() })
      .where(eq(fiscalYears.id, workspace.year.id));
    return { ok: true, message: "Exercice enregistré" };
  });
}

const statusField = z.enum(["brouillon", "verifie", "declare"]);

export async function setStatus(status: z.input<typeof statusField>): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    await db.update(fiscalYears).set({ status: statusField.parse(status), updatedAt: new Date() }).where(eq(fiscalYears.id, workspace.year.id));
  });
}

const carries = z.object({
  kind: z.enum(["amortissement", "deficit"]),
  items: z.array(z.object({ originYear: z.number().int().min(1990).max(2100), amount: centsField.positive() })).max(40),
});

export async function saveCarries(value: z.input<typeof carries>): Promise<ActionResult> {
  return mutate(async (db, workspace) => {
    const input = carries.parse(value);
    if (input.items.some((item) => item.originYear >= workspace.year.year)) return { ok: false, error: "L'origine doit précéder l'exercice" };
    if (new Set(input.items.map((item) => item.originYear)).size !== input.items.length) return { ok: false, error: "Une seule ligne par année" };
    await db.transaction(async (tx) => {
      await tx.delete(carryforwards).where(and(eq(carryforwards.fiscalYearId, workspace.year.id), eq(carryforwards.kind, input.kind)));
      if (input.items.length > 0) {
        await tx.insert(carryforwards).values(input.items.map((item) => ({ ...item, kind: input.kind, fiscalYearId: workspace.year.id })));
      }
    });
    return { ok: true, message: "Reports enregistrés" };
  });
}

const rule = z.object({
  pattern: z.string().trim().min(2, "Motif trop court").max(80),
  account: z.string().refine(isTransactionAccount, "Compte non proposé"),
  direction: z.enum(["in", "out", "any"]),
});

export async function addRule(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return mutate(async (db) => {
    await db.insert(categoryRules).values(rule.parse(formObject(formData)));
    return { ok: true, message: "Règle ajoutée" };
  });
}

export async function deleteRule(id: number): Promise<ActionResult> {
  return mutate(async (db) => {
    await db.delete(categoryRules).where(eq(categoryRules.id, z.number().int().parse(id)));
  });
}

/** Ouvre l'exercice suivant avec les soldes de clôture et les stocks 39 C et déficits. */
export async function openNextYear(): Promise<ActionResult> {
  const result = await mutate(async (db, workspace) => {
    const next = workspace.year.year + 1;
    if (workspace.years.some((item) => item.year === next)) return { ok: false, error: `L'exercice ${next} existe déjà` };
    const computed = computeYear(toYearInput(workspace));
    const start = addDays(workspace.year.endDate, 1);
    const [created] = await db
      .insert(fiscalYears)
      .values({
        propertyId: workspace.property.id,
        year: next,
        startDate: start,
        endDate: addDays(addMonths(start, 12), -1),
        openingBank: computed.closing.bank,
        openingLoan: computed.closing.loan,
        openingDeposits: computed.closing.deposits,
      })
      .returning({ id: fiscalYears.id });
    const stocks = [
      ...computed.depreciationStocksClosing.map((item) => ({ kind: "amortissement", originYear: item.originYear, amount: item.remaining })),
      ...computed.taxLossStocksClosing.map((item) => ({ kind: "deficit", originYear: item.originYear, amount: item.remaining })),
    ].filter((item) => item.amount > 0);
    if (stocks.length > 0) await db.insert(carryforwards).values(stocks.map((item) => ({ ...item, fiscalYearId: created!.id })));
    (await cookies()).set(YEAR_COOKIE, String(created!.id), { path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
    return { ok: true, message: `Exercice ${next} ouvert` };
  });
  return result;
}

export async function selectYear(id: number): Promise<void> {
  await requireUser();
  (await cookies()).set(YEAR_COOKIE, String(z.number().int().parse(id)), { path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
}

const setup = propertyForm.extend({ year: z.coerce.number().int().min(2020).max(2100) });

/** Premier lancement sur une base vide : crée le bien et l'exercice. */
export async function createWorkspace(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireUser();
  const parsed = setup.safeParse(formObject(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  if (await getProperty()) return { ok: false, error: "Le dossier existe déjà" };
  const { year, ...property } = parsed.data;
  const db = await getDb();
  const [created] = await db.insert(properties).values(property).returning({ id: properties.id });
  const start = `${year}-01-01` < property.activityStart ? property.activityStart : `${year}-01-01`;
  await db.insert(fiscalYears).values({ propertyId: created!.id, year, startDate: start, endDate: `${year}-12-31` });
  revalidatePath("/", "layout");
  redirect("/parametres");
}
