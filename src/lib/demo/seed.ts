import { DEFAULT_GRID, ventilate } from "@/lib/engine/components";
import type { Database } from "@/lib/db/client";
import { assets, carryforwards, fiscalYears, properties, transactions } from "@/lib/db/schema";
import { DEMO_TRANSACTIONS_2026 } from "./transactions-2026";

/** Colocation de Mérignac en 2026, ouverte avec les reports du dossier golden/merignac-2026. */
export const DEMO = {
  property: {
    name: "Colocation Mérignac",
    address: "12 avenue de la Somme",
    city: "33700 Mérignac",
    siret: "91234567500009",
    activityStart: "2024-09-01",
  },
  year: { year: 2026, startDate: "2026-01-01", endDate: "2026-12-31", openingBank: 823_098, openingLoan: 24_216_438, openingDeposits: 0 },
  carry: [
    { kind: "amortissement", originYear: 2024, amount: 396_617 },
    { kind: "amortissement", originYear: 2025, amount: 586_406 },
    { kind: "deficit", originYear: 2024, amount: 253_536 },
  ],
  acquisition: { groupLabel: "Appartement T4", serviceDate: "2024-09-01", price: 26_800_000, fees: 1_960_000, land: 4_020_000, furniture: 980_000, furnitureMonths: 84 },
} as const;

export async function seedDemo(db: Database): Promise<void> {
  const [property] = await db.insert(properties).values(DEMO.property).returning({ id: properties.id });
  const [year] = await db
    .insert(fiscalYears)
    .values({ propertyId: property!.id, ...DEMO.year })
    .returning({ id: fiscalYears.id });
  const drafts = ventilate({ ...DEMO.acquisition, grid: DEFAULT_GRID });
  await db.insert(assets).values(drafts.map((draft, position) => ({ ...draft, propertyId: property!.id, position })));
  await db.insert(carryforwards).values(DEMO.carry.map((item) => ({ ...item, fiscalYearId: year!.id })));

  const totals = new Map<string, number>();
  for (const [, piece, , , amount] of DEMO_TRANSACTIONS_2026) {
    if (piece.startsWith("PRET-")) totals.set(piece, (totals.get(piece) ?? 0) + amount);
  }
  await db.insert(transactions).values(
    DEMO_TRANSACTIONS_2026.map(([date, piece, label, account, amount]) => ({
      fiscalYearId: year!.id,
      date,
      label,
      amount,
      account,
      piece,
      source: totals.has(piece) ? "ventilation" : "csv",
      groupId: totals.has(piece) ? piece : null,
      sourceAmount: totals.get(piece) ?? null,
    })),
  );
}
