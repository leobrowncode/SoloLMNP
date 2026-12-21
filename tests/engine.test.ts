import { describe, expect, it } from "vitest";
import { computeYear, LMP_THRESHOLD } from "@/lib/engine/build";
import { DEFAULT_GRID, ventilate } from "@/lib/engine/components";
import { addMonths } from "@/lib/engine/dates";
import { cumulativeBefore, dotation, planEnd, schedule, splitBase } from "@/lib/engine/depreciation";
import { applyLmnp, depreciationStocksAfter, taxLossStocksAfter } from "@/lib/engine/fiscal";
import { priorDeficitBox } from "@/lib/engine/liasse";
import { formatEuros, parseAmount, roundToEuro } from "@/lib/engine/money";
import { sirenValid, siretValid } from "@/lib/engine/siren";
import type { YearInput } from "@/lib/engine/types";

describe("montants", () => {
  it.each([
    ["1 234,56", 123456],
    ["1234.56", 123456],
    ["-12,3", -1230],
    ["(45,00)", -4500],
    ["+120 €", 12000],
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["12-", -1200],
    ["0,05", 5],
    ["abc", null],
    ["", null],
  ])("lit %s", (text, cents) => {
    expect(parseAmount(text)).toBe(cents);
  });

  it("formate et arrondit à l'euro", () => {
    expect(formatEuros(123456)).toBe("1\u202f234,56\u00a0€");
    expect(formatEuros(-5)).toBe("-0,05\u00a0€");
    expect(roundToEuro(12350)).toBe(124);
    expect(roundToEuro(12349)).toBe(123);
    expect(roundToEuro(-12350)).toBe(-124);
  });
});

describe("dates et amortissement", () => {
  it("ramène le jour au dernier jour du mois", () => {
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2025-01-31", 1)).toBe("2025-02-28");
    expect(addMonths("2024-09-01", 480)).toBe("2064-09-01");
  });

  it("calcule le prorata temporis en jours réels", () => {
    const plan = { base: 54_900, durationMonths: 60, serviceDate: "2026-03-15" };
    expect(planEnd(plan)).toBe("2031-03-14");
    // 292 jours en 2026 sur 1 826 jours de plan.
    expect(dotation(plan, "2026-01-01", "2026-12-31")).toBe(Math.floor((2 * 54_900 * 292 + 1826) / (2 * 1826)));
    expect(cumulativeBefore(plan, "2027-01-01")).toBe(dotation(plan, "2026-01-01", "2026-12-31"));
  });

  it("amortit exactement la base sur la durée du plan", () => {
    for (const plan of [
      { base: 9_896_000, durationMonths: 480, serviceDate: "2024-09-01" },
      { base: 980_000, durationMonths: 84, serviceDate: "2024-09-01" },
      { base: 1_234_567, durationMonths: 37, serviceDate: "2023-02-28" },
    ]) {
      const rows = schedule(plan);
      expect(rows.reduce((acc, row) => acc + row.dotation, 0)).toBe(plan.base);
      expect(rows.at(-1)!.net).toBe(0);
    }
  });

  it("ventile par composants avec le reliquat sur le dernier poste", () => {
    expect(splitBase(1001, [5000, 5000])).toEqual([500, 501]);
    const drafts = ventilate({ groupLabel: "Mérignac", serviceDate: "2024-09-01", price: 26_800_000, fees: 1_960_000, land: 4_020_000, furniture: 980_000, furnitureMonths: 84, grid: DEFAULT_GRID });
    expect(drafts.map((item) => item.key)).toEqual(["terrain", "gros_oeuvre", "toiture", "facade", "electricite", "plomberie", "agencements", "mobilier"]);
    expect(drafts.reduce((acc, item) => acc + item.gross, 0)).toBe(26_800_000 + 1_960_000 + 980_000);
    expect(drafts.find((item) => item.key === "gros_oeuvre")!.gross).toBe(9_896_000);
  });
});

describe("plafonnement 39 C et déficits", () => {
  it("reprend l'exemple chiffré du BOFiP (BOI-BIC-AMT-20-40-10-20)", () => {
    const split = applyLmnp({ year: 2026, income: 250_000, otherCharges: 100_000, depreciation: 305_000, depreciationStocks: [], taxLossStocks: [] });
    expect(split.capacity).toBe(150_000);
    expect(split.currentDeductible).toBe(150_000);
    expect(split.unusedDepreciation).toBe(155_000);
    expect(split.fiscalResult).toBe(0);
    expect(split.accountingResult).toBe(-155_000);
    expect(depreciationStocksAfter(2026, [], split)).toEqual([{ originYear: 2026, remaining: 155_000 }]);
  });

  it("utilise le stock 39 C du plus ancien au plus récent, sans péremption", () => {
    const split = applyLmnp({
      year: 2026,
      income: 1_000_000,
      otherCharges: 200_000,
      depreciation: 500_000,
      depreciationStocks: [
        { originYear: 2012, remaining: 100_000 },
        { originYear: 2020, remaining: 400_000 },
      ],
      taxLossStocks: [],
    });
    expect(split.priorDepreciationUsed).toBe(300_000);
    expect(split.depreciationUses).toEqual([
      { originYear: 2012, amount: 100_000, remainingAfter: 0 },
      { originYear: 2020, amount: 200_000, remainingAfter: 200_000 },
    ]);
    expect(split.fiscalBeforeLosses).toBe(0);
    expect(depreciationStocksAfter(2026, [{ originYear: 2012, remaining: 100_000 }, { originYear: 2020, remaining: 400_000 }], split)).toEqual([
      { originYear: 2020, remaining: 200_000 },
    ]);
  });

  it("ne crée pas de déficit par l'amortissement, seulement par les charges", () => {
    const split = applyLmnp({ year: 2026, income: 100_000, otherCharges: 250_000, depreciation: 80_000, depreciationStocks: [], taxLossStocks: [] });
    expect(split.currentDeductible).toBe(0);
    expect(split.unusedDepreciation).toBe(80_000);
    expect(split.fiscalResult).toBe(-150_000);
    expect(split.taxLoss).toBe(150_000);
  });

  it("impute les déficits sur 10 ans et fait expirer les plus anciens", () => {
    const stocks = [
      { originYear: 2015, remaining: 50_000 },
      { originYear: 2016, remaining: 70_000 },
      { originYear: 2024, remaining: 90_000 },
    ];
    const split = applyLmnp({ year: 2026, income: 500_000, otherCharges: 300_000, depreciation: 0, depreciationStocks: [], taxLossStocks: stocks });
    expect(split.taxLossExpiries).toEqual([{ originYear: 2015, amount: 50_000, remainingAfter: 0 }]);
    expect(split.priorTaxLossUsed).toBe(160_000);
    expect(split.fiscalResult).toBe(40_000);
    expect(taxLossStocksAfter(2026, stocks, split)).toEqual([]);
  });

  it("place les déficits antérieurs dans les cases 5GA à 5GJ", () => {
    expect(priorDeficitBox(2016, 2026)).toBe("5GA");
    expect(priorDeficitBox(2025, 2026)).toBe("5GJ");
    expect(priorDeficitBox(2015, 2026)).toBeNull();
    expect(priorDeficitBox(2024, 2025)).toBe("5GJ");
  });
});

function baseInput(overrides: Partial<YearInput> = {}): YearInput {
  return {
    siren: "912345675",
    year: 2026,
    start: "2026-01-01",
    end: "2026-12-31",
    activityStart: "2024-09-01",
    opening: { bank: 500_000, loan: 0, deposits: 0 },
    assets: [],
    transactions: [],
    carry: { depreciation: [], deficits: [] },
    ...overrides,
  };
}

describe("exercice complet", () => {
  it("passe une acquisition de l'exercice et l'amortit au prorata", () => {
    const result = computeYear(
      baseInput({
        assets: [{ key: "lave-linge", label: "Lave-linge", category: "mobilier", account: "218400", depreciationAccount: "281840", gross: 54_900, durationMonths: 60, serviceDate: "2026-03-15" }],
        transactions: [{ id: "1", date: "2026-01-03", label: "Loyer", amount: 59_500, account: "706000" }],
      }),
    );
    const acquisition = result.entries.find((entry) => entry.piece === "ACQ")!;
    expect(acquisition.date).toBe("2026-03-15");
    expect(result.liasse.cases["2033-C-SD/472"]).toBe(54_900);
    expect(result.liasse.cases["2033-C-SD/562"]).toBe(result.depreciation);
    expect(result.controls.find((item) => item.code === "BILAN")!.severity).toBe("ok");
    expect(result.fec.report.valid).toBe(true);
  });

  it("exclut les transactions à catégoriser, ignorées ou hors exercice et le signale", () => {
    const result = computeYear(
      baseInput({
        transactions: [
          { id: "1", date: "2026-01-03", label: "Loyer", amount: 59_500, account: "706000" },
          { id: "2", date: "2026-01-04", label: "Inconnu", amount: -1_000, account: null },
          { id: "3", date: "2026-01-05", label: "Courses perso", amount: -5_000, account: "IGNORE" },
          { id: "4", date: "2025-12-31", label: "Ancien", amount: -1_000, account: "627000" },
        ],
      }),
    );
    expect(result.income).toBe(59_500);
    expect(result.otherCharges).toBe(0);
    expect(result.counts).toEqual({ transactions: 4, uncategorized: 1, ignored: 1, outside: 1 });
    expect(result.controls.map((item) => item.code)).toEqual(expect.arrayContaining(["A_CATEGORISER", "HORS_EXERCICE", "LOYERS_MANQUANTS"]));
  });

  it("alerte au-dessus du seuil LMP et sur un SIREN invalide", () => {
    const result = computeYear(
      baseInput({
        siren: "123456789",
        transactions: [{ id: "1", date: "2026-06-01", label: "Loyers", amount: LMP_THRESHOLD + 1, account: "706000" }],
      }),
    );
    expect(result.controls.find((item) => item.code === "SEUIL_LMP")!.severity).toBe("warning");
    expect(result.controls.find((item) => item.code === "SIREN")!.severity).toBe("error");
  });

  it("vérifie les clés de Luhn", () => {
    expect(sirenValid("912345675")).toBe(true);
    expect(sirenValid("912345676")).toBe(false);
    expect(siretValid("91234567500009")).toBe(true);
  });
});
