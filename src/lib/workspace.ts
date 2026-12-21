import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { AuthError, requireUser } from "@/lib/auth/server";
import type { CategoryRule } from "@/lib/csv/categorize";
import { getDb, type Database } from "@/lib/db/client";
import {
  assets,
  carryforwards,
  categoryRules,
  fiscalYears,
  properties,
  transactions,
  type Asset,
  type Carryforward,
  type FiscalYear,
  type Property,
  type Transaction,
} from "@/lib/db/schema";
import { computeYear, type YearResult } from "@/lib/engine/build";
import type { AssetCategory } from "@/lib/engine/components";
import { cumulativeBefore } from "@/lib/engine/depreciation";
import type { YearInput } from "@/lib/engine/types";

export const YEAR_COOKIE = "sololmnp_exercice";

export interface Workspace {
  property: Property;
  years: FiscalYear[];
  year: FiscalYear;
  assets: Asset[];
  transactions: Transaction[];
  carries: Carryforward[];
  rules: CategoryRule[];
}

export const getProperty = cache(async (): Promise<Property | null> => {
  const db = await getDb();
  const [property] = await db.select().from(properties).orderBy(asc(properties.id)).limit(1);
  return property ?? null;
});

export async function loadWorkspace(db: Database, wanted?: number): Promise<Workspace | null> {
  const [property] = await db.select().from(properties).orderBy(asc(properties.id)).limit(1);
  if (!property) return null;
  const years = await db.select().from(fiscalYears).where(eq(fiscalYears.propertyId, property.id)).orderBy(desc(fiscalYears.year));
  if (years.length === 0) return null;
  const year = years.find((item) => item.id === wanted) ?? years[0]!;
  const [assetRows, transactionRows, carryRows, ruleRows] = await Promise.all([
    db.select().from(assets).where(eq(assets.propertyId, property.id)).orderBy(asc(assets.position), asc(assets.id)),
    db.select().from(transactions).where(eq(transactions.fiscalYearId, year.id)).orderBy(asc(transactions.date), asc(transactions.id)),
    db.select().from(carryforwards).where(eq(carryforwards.fiscalYearId, year.id)).orderBy(asc(carryforwards.originYear)),
    db.select().from(categoryRules).orderBy(asc(categoryRules.id)),
  ]);
  return {
    property,
    years,
    year,
    assets: assetRows,
    transactions: transactionRows,
    carries: carryRows,
    rules: ruleRows.map((rule) => ({ pattern: rule.pattern, account: rule.account, direction: rule.direction as CategoryRule["direction"] })),
  };
}

export const getWorkspace = cache(async (): Promise<Workspace | null> => {
  try {
    await requireUser();
  } catch (error) {
    if (error instanceof AuthError) redirect("/connexion");
    throw error;
  }
  const wanted = Number((await cookies()).get(YEAR_COOKIE)?.value);
  return loadWorkspace(await getDb(), wanted);
});

/** Le cumul saisi vaut au début du premier exercice suivi ; il est prolongé par le plan pour les suivants. */
function openingDepreciation(asset: Asset, firstStart: string, start: string): number | null {
  if (asset.priorDepreciation === null || asset.serviceDate >= firstStart) return null;
  const plan = { base: asset.gross, durationMonths: asset.durationMonths, serviceDate: asset.serviceDate };
  return Math.min(asset.gross, asset.priorDepreciation + cumulativeBefore(plan, start) - cumulativeBefore(plan, firstStart));
}

export function toYearInput(workspace: Workspace): YearInput {
  const { property, year } = workspace;
  const firstStart = workspace.years.reduce((first, item) => (item.startDate < first ? item.startDate : first), year.startDate);
  return {
    siren: property.siret.slice(0, 9),
    year: year.year,
    start: year.startDate,
    end: year.endDate,
    activityStart: property.activityStart,
    opening: { bank: year.openingBank, loan: year.openingLoan, deposits: year.openingDeposits },
    assets: workspace.assets
      .filter((asset) => asset.serviceDate <= year.endDate)
      .map((asset) => ({
        key: asset.key,
        label: asset.label,
        category: asset.category as AssetCategory,
        account: asset.account,
        depreciationAccount: asset.depreciationAccount,
        gross: asset.gross,
        durationMonths: asset.durationMonths,
        serviceDate: asset.serviceDate,
        priorDepreciation: openingDepreciation(asset, firstStart, year.startDate),
        groupLabel: asset.groupLabel,
      })),
    transactions: workspace.transactions.map((item) => ({
      id: String(item.id),
      date: item.date,
      label: item.label,
      amount: item.amount,
      account: item.account,
      piece: item.piece || null,
    })),
    carry: {
      depreciation: workspace.carries.filter((item) => item.kind === "amortissement").map((item) => ({ originYear: item.originYear, remaining: item.amount })),
      deficits: workspace.carries.filter((item) => item.kind === "deficit").map((item) => ({ originYear: item.originYear, remaining: item.amount })),
    },
  };
}

export interface Computed {
  workspace: Workspace;
  result: YearResult | null;
  error: string | null;
}

export const getComputed = cache(async (): Promise<Computed | null> => {
  const workspace = await getWorkspace();
  if (!workspace) return null;
  try {
    return { workspace, result: computeYear(toYearInput(workspace)), error: null };
  } catch (error) {
    return { workspace, result: null, error: error instanceof Error ? error.message : String(error) };
  }
});

export async function requireComputed(): Promise<Computed> {
  const computed = await getComputed();
  if (!computed) redirect("/bienvenue");
  return computed;
}

export const STATUS_LABELS: Record<string, string> = { brouillon: "Brouillon", verifie: "Vérifié", declare: "Déclaré" };
