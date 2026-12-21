import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { bankLines, guessMapping, mapRows, markDuplicates, readBankFile } from "@/lib/csv/bank";
import { categorize } from "@/lib/csv/categorize";
import { createDemoDatabase, type Database } from "@/lib/db/client";
import { assets, carryforwards, fiscalYears, transactions } from "@/lib/db/schema";
import { computeYear, nextYearInput } from "@/lib/engine/build";
import { validateFec } from "@/lib/engine/fec-validate";
import { loadWorkspace, toYearInput, type Workspace } from "@/lib/workspace";
import { readExpected } from "./helpers/golden";

let db: Database;
let workspace: Workspace;

beforeAll(async () => {
  db = await createDemoDatabase();
  workspace = (await loadWorkspace(db))!;
});

describe("base de démo (PGlite, migrations Drizzle)", () => {
  it("charge le dossier de Mérignac 2026", () => {
    expect(workspace.property.siret).toBe("91234567500009");
    expect(workspace.year).toMatchObject({ year: 2026, startDate: "2026-01-01", endDate: "2026-12-31", status: "brouillon" });
    expect(workspace.assets).toHaveLength(8);
    expect(workspace.transactions).toHaveLength(124);
    expect(workspace.carries.map((item) => [item.kind, item.originYear, item.amount])).toEqual([
      ["amortissement", 2024, 396_617],
      ["deficit", 2024, 253_536],
      ["amortissement", 2025, 586_406],
    ]);
  });

  it("retrouve au centime l'oracle Python de 2026", () => {
    const expected = readExpected("merignac-2026").annees["2026"] as Record<string, number>;
    const result = computeYear(toYearInput(workspace));
    expect({
      produits: result.income,
      autres_charges: result.otherCharges,
      dotation: result.depreciation,
      plafond: result.split.capacity,
      non_deduit: result.split.unusedDepreciation,
      resultat_comptable: result.split.accountingResult,
      resultat_fiscal: result.split.fiscalResult,
      banque: result.closing.bank,
      emprunt_fin: result.closing.loan,
      stock_39c_fin: result.depreciationStocksClosing.reduce((acc, stock) => acc + stock.remaining, 0),
      stock_deficit_fin: result.taxLossStocksClosing.reduce((acc, stock) => acc + stock.remaining, 0),
      ecritures: result.fec.report.entryCount,
      fec_lignes: result.fec.report.lineCount,
    }).toEqual({
      produits: expected.produits,
      autres_charges: expected.autres_charges,
      dotation: expected.dotation,
      plafond: expected.plafond,
      non_deduit: expected.non_deduit,
      resultat_comptable: expected.resultat_comptable,
      resultat_fiscal: expected.resultat_fiscal,
      banque: expected.banque,
      emprunt_fin: expected.emprunt_fin,
      stock_39c_fin: expected.stock_39c_fin,
      stock_deficit_fin: expected.stock_deficit_fin,
      ecritures: expected.ecritures,
      fec_lignes: expected.fec_lignes,
    });
    expect(validateFec(new TextEncoder().encode(result.fec.content), "2026-01-01", "2026-12-31").valid).toBe(true);
    expect(result.controls.filter((item) => item.severity === "error")).toEqual([]);
  });

  it("prolonge un cumul d'amortissement saisi sur les exercices suivants", async () => {
    const grosOeuvre = workspace.assets.find((asset) => asset.key === "gros_oeuvre")!;
    await db.update(assets).set({ priorDepreciation: 329_867 }).where(eq(assets.id, grosOeuvre.id));
    const reloaded = (await loadWorkspace(db))!;
    const result = computeYear(toYearInput(reloaded));
    expect(result.split.fiscalResult).toBe(computeYear(toYearInput(workspace)).split.fiscalResult);
    const next = nextYearInput(result, { year: 2027, start: "2027-01-01", end: "2027-12-31", transactions: [] });
    const chained = computeYear(next);
    const [created] = await db
      .insert(fiscalYears)
      .values({ propertyId: workspace.property.id, year: 2027, startDate: "2027-01-01", endDate: "2027-12-31", openingBank: result.closing.bank, openingLoan: result.closing.loan })
      .returning();
    await db.insert(carryforwards).values([
      ...result.depreciationStocksClosing.map((stock) => ({ fiscalYearId: created!.id, kind: "amortissement", originYear: stock.originYear, amount: stock.remaining })),
      ...result.taxLossStocksClosing.map((stock) => ({ fiscalYearId: created!.id, kind: "deficit", originYear: stock.originYear, amount: stock.remaining })),
    ]);
    const from2027 = computeYear(toYearInput((await loadWorkspace(db, created!.id))!));
    expect(from2027.depreciation).toBe(chained.depreciation);
    expect(from2027.split.fiscalResult).toBe(chained.split.fiscalResult);
    expect(from2027.closing).toEqual(chained.closing);
    expect(toYearInput((await loadWorkspace(db, created!.id))!).assets.find((asset) => asset.key === "gros_oeuvre")!.priorDepreciation).toBe(329_867 + 247_230);
    await db.delete(fiscalYears).where(eq(fiscalYears.id, created!.id));
    await db.update(assets).set({ priorDepreciation: null }).where(eq(assets.id, grosOeuvre.id));
  });

  it("refuse une transaction à montant nul", async () => {
    await expect(db.insert(transactions).values({ fiscalYearId: workspace.year.id, date: "2026-03-01", label: "Zéro", amount: 0 })).rejects.toThrow();
  });
});

describe("import du relevé d'exemple", () => {
  it("détecte l'encodage, mappe Débit / Crédit, écarte les doublons et catégorise", () => {
    const bytes = readFileSync(join(process.cwd(), "public/exemples/releve-merignac-decembre-2026.csv"));
    const table = readBankFile(new Uint8Array(bytes));
    expect(table.encoding).toBe("windows-1252");
    expect(table.separator).toBe(";");
    const rows = mapRows(table, guessMapping(table.headers, table.rows));
    expect(rows).toHaveLength(10);
    expect(rows.every((row) => row.errors.length === 0)).toBe(true);
    const duplicates = markDuplicates(rows, bankLines(workspace.transactions));
    expect(duplicates).toEqual([true, true, true, true, true, true, true, true, false, false]);
    expect(rows.map((row) => categorize(row.label, row.amount!))).toEqual([
      "706000",
      "706000",
      "706000",
      "164000",
      "626000",
      "606100",
      "635110",
      "606100",
      "606300",
      null,
    ]);
  });
});
