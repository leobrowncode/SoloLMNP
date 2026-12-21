/**
 * Oracle : les sorties figées du moteur Python v1 (golden/*), retrouvées au centime.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeYear, nextYearInput, type YearResult } from "@/lib/engine/build";
import { FEC_COLUMNS } from "@/lib/engine/fec";
import type { YearInput } from "@/lib/engine/types";
import { firstYearInput, GOLDEN, loadGolden, readCsvMovements, readExpected } from "./helpers/golden";

function chain(name: string): YearResult[] {
  const dossier = loadGolden(name);
  const results: YearResult[] = [computeYear(firstYearInput(dossier))];
  for (const next of dossier.years.slice(1)) {
    results.push(computeYear(nextYearInput(results.at(-1)!, next)));
  }
  return results;
}

function anSide(result: YearResult, account: string, side: "debit" | "credit"): number {
  return result.entries
    .filter((entry) => entry.journal === "AN")
    .flatMap((entry) => entry.lines)
    .filter((line) => line.account === account)
    .reduce((acc, line) => acc + line[side], 0);
}

function publicView(result: YearResult): Record<string, unknown> {
  const composants: Record<string, number> = {};
  for (const asset of result.assets) if (asset.dotation || asset.category !== "terrain") composants[asset.key] = asset.dotation;
  delete composants.terrain;
  const split = result.split;
  return {
    produits: result.income,
    autres_charges: result.otherCharges,
    dotation: result.depreciation,
    plafond: split.capacity,
    dotation_deductible: split.currentDeductible,
    amortissement_anterieur_utilise: split.priorDepreciationUsed,
    deficit_anterieur_utilise: split.priorTaxLossUsed,
    non_deduit: split.unusedDepreciation,
    resultat_comptable: split.accountingResult,
    resultat_fiscal_avant_deficits: split.fiscalBeforeLosses,
    resultat_fiscal: split.fiscalResult,
    deficit_cree: Math.max(0, -split.fiscalBeforeLosses),
    banque: result.nets.get("512000") ?? 0,
    emprunt_fin: 0 - (result.nets.get("164000") ?? 0),
    actif_net: result.liasse.cases["2033-A-SD/112"],
    passif: result.liasse.cases["2033-A-SD/180"],
    compte_108_fin: 0 - (result.nets.get("108000") ?? 0),
    compte_108_apres_affectation: result.closing.capital,
    ouverture_213: anSide(result, "213000", "debit"),
    ouverture_281300: anSide(result, "281300", "credit"),
    ouverture_108: anSide(result, "108000", "credit"),
    stock_39c_fin: result.depreciationStocksClosing.reduce((acc, stock) => acc + stock.remaining, 0),
    stock_deficit_fin: result.taxLossStocksClosing.reduce((acc, stock) => acc + stock.remaining, 0),
    composants,
    ecritures: result.entries.length,
    fec_lignes: result.fec.report.lineCount,
    fec_nom: result.fec.filename,
    fec_valide: result.fec.report.valid,
  };
}

const IGNORED_KEYS = new Set(["liasse", "fec_sha256", "cases"]);

function compare(name: string, year: string, result: YearResult, expected: Record<string, unknown>, skipCase: (key: string) => boolean = () => false) {
  const view = publicView(result);
  for (const [key, value] of Object.entries(expected)) {
    if (IGNORED_KEYS.has(key)) continue;
    expect(view[key], `${name} ${year} ${key}`).toEqual(value);
  }
  const cases = (expected.cases ?? {}) as Record<string, number>;
  for (const [key, value] of Object.entries(cases)) {
    if (key.startsWith("2033-E-SD/") || skipCase(key)) continue;
    expect(result.liasse.cases[key], `${name} ${year} ${key}`).toBe(value);
  }
  expect(result.liasse.cases["2033-A-SD/112"]).toBe(result.liasse.cases["2033-A-SD/180"]);
  expect(result.fec.report.blocking).toEqual([]);
}

describe.each(["premier-exercice", "plafond-39c", "deficit-imputation", "merignac-2026"])("oracle Python : %s", (name) => {
  const expected = readExpected(name);
  const results = chain(name);
  const millesime = Object.entries(expected.annees).find(([, payload]) => payload.cases)?.[0];

  it.each(Object.keys(expected.annees))("exercice %s au centime", (year) => {
    const result = results.find((item) => item.input.year === Number(year));
    expect(result).toBeDefined();
    // 5GA à 5GJ : l'oracle suit le millésime 2025. Les revenus 2026 décalent d'un an.
    const skip = (key: string) => year !== "2025" && key.startsWith("2042-C-PRO/5G");
    compare(name, year, result!, expected.annees[year]!, skip);
  });

  it("chaque exercice produit un FEC valide et un bilan équilibré", () => {
    for (const result of results) {
      expect(result.fec.report.valid).toBe(true);
      expect(result.controls.find((item) => item.code === "BILAN")?.severity).toBe("ok");
      expect(result.controls.find((item) => item.code === "IMMOBILISATIONS")?.severity).toBe("ok");
    }
    expect(millesime).toBeDefined();
  });
});

describe("Mérignac 2026 démarré avec les reports d'ouverture", () => {
  const expected = readExpected("merignac-2026");
  const dossier = loadGolden("merignac-2026");
  const input: YearInput = {
    siren: dossier.siren,
    year: 2026,
    start: "2026-01-01",
    end: "2026-12-31",
    activityStart: "2024-09-01",
    opening: { bank: 823_098, loan: 24_216_438, deposits: 0 },
    assets: dossier.assets,
    transactions: readCsvMovements(join(GOLDEN, "merignac-2026", "input", "mouvements-2026.csv")),
    carry: {
      depreciation: [
        { originYear: 2024, remaining: 396_617 },
        { originYear: 2025, remaining: 586_406 },
      ],
      deficits: [{ originYear: 2024, remaining: 253_536 }],
    },
  };
  const result = computeYear(input);

  it("retrouve l'exercice 2026 de l'oracle au centime", () => {
    compare("merignac-2026 ouverture", "2026", result, expected.annees["2026"]!, (key) => key.startsWith("2042-C-PRO/5G"));
  });

  it("retrouve les à-nouveaux 2026 de l'oracle", () => {
    const an = result.entries.find((entry) => entry.journal === "AN")!;
    const nets = Object.fromEntries(an.lines.map((line) => [line.account, line.debit - line.credit]));
    expect(nets).toEqual(expected.an_2026);
  });

  it("reporte le déficit 2024 en 5GI pour les revenus 2026", () => {
    expect(result.liasse.cases["2042-C-PRO/5GI"]).toBe(253_536);
    expect(result.liasse.cases["2042-C-PRO/5GJ"]).toBeUndefined();
  });

  it("produit le même FEC que l'oracle, zone par zone (hors libellés de compte et de journal)", () => {
    const oracle = readFileSync(join(GOLDEN, "merignac-2026", "fec-2026.txt"), "utf-8").split(/\r?\n/).filter(Boolean);
    const ours = result.fec.content.split("\r\n").filter(Boolean);
    expect(ours[0]).toBe(oracle[0]);
    expect(ours.length).toBe(oracle.length);
    const skip = new Set([FEC_COLUMNS.indexOf("JournalLib"), FEC_COLUMNS.indexOf("CompteLib")]);
    const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    ours.slice(1).forEach((line, index) => {
      const a = plain(line).split("\t").filter((_, position) => !skip.has(position));
      const b = plain(oracle[index + 1]!).split("\t").filter((_, position) => !skip.has(position));
      expect(a, `ligne ${index + 2}`).toEqual(b);
    });
  });
});
