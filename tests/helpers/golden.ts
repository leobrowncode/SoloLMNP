import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { parseCsv } from "@/lib/csv/parse";
import { DEFAULT_GRID } from "@/lib/engine/components";
import { splitBase } from "@/lib/engine/depreciation";
import type { AssetInput, TransactionInput, YearInput } from "@/lib/engine/types";

export const GOLDEN = join(process.cwd(), "golden");

/** Libellés du moteur v1, pour comparer le FEC ligne à ligne. */
const V1_LABELS: Record<string, string> = {
  gros_oeuvre: "Gros oeuvre",
  toiture: "Toiture et etancheite",
  facade: "Facade et menuiseries",
  electricite: "Installations electriques",
  plomberie: "Plomberie et sanitaires",
  agencements: "Agencements interieurs",
};

interface RawDossier {
  siret: string;
  debut_activite: string;
  bien: Record<string, string | number>;
  emprunt?: { capital_centimes: number; date: string };
  apport_centimes: number;
  exercices: { debut: string; fin: string; mouvements: string }[];
}

export interface GoldenDossier {
  siren: string;
  activityStart: string;
  assets: AssetInput[];
  years: { year: number; start: string; end: string; transactions: TransactionInput[] }[];
}

export function readCsvMovements(path: string): TransactionInput[] {
  const lines = parseCsv(readFileSync(path, "utf-8"), ",");
  const header = lines[0]!;
  return lines.slice(1).map((cells, index) => {
    const row = Object.fromEntries(header.map((name, position) => [name, cells[position] ?? ""]));
    return {
      id: `csv-${index}`,
      date: row.date!,
      label: row.libelle!,
      piece: row.piece!,
      account: row.compte!,
      amount: Number(row.credit_centimes) - Number(row.debit_centimes),
    };
  });
}

export function loadGolden(name: string): GoldenDossier {
  const folder = join(GOLDEN, name, "input");
  const raw = parse(readFileSync(join(folder, "dossier.yaml"), "utf-8")) as RawDossier;
  const bien = raw.bien;
  const service = String(bien.date_mise_en_service);
  const base = Number(bien.batiment_centimes) + Number(bien.frais_centimes ?? 0);
  const assets: AssetInput[] = [];
  const land = Number(bien.terrain_centimes ?? 0);
  if (land) {
    assets.push({ key: "terrain", label: "Terrain", category: "terrain", account: "211000", depreciationAccount: null, gross: land, durationMonths: 0, serviceDate: service });
  }
  if ((bien.ventilation ?? "composants") === "composants") {
    const parts = splitBase(base, DEFAULT_GRID.map((item) => item.ratio));
    DEFAULT_GRID.forEach((item, index) => {
      const gross = parts[index]!;
      if (gross <= 0) return;
      assets.push({ key: item.key, label: V1_LABELS[item.key]!, category: item.category, account: item.account, depreciationAccount: item.depreciationAccount, gross, durationMonths: item.durationMonths, serviceDate: service });
    });
  } else {
    assets.push({
      key: "construction",
      label: "Construction",
      category: "gros_oeuvre",
      account: String(bien.compte_immobilisation ?? "213000"),
      depreciationAccount: String(bien.compte_amortissement ?? "281300"),
      gross: base,
      durationMonths: Number(bien.duree_mois),
      serviceDate: service,
    });
  }
  const furniture = Number(bien.mobilier_centimes ?? 0);
  if (furniture) {
    assets.push({ key: "mobilier", label: "Mobilier", category: "mobilier", account: "218400", depreciationAccount: "281840", gross: furniture, durationMonths: Number(bien.mobilier_duree_mois), serviceDate: service });
  }
  const years = raw.exercices.map((exercice) => {
    const transactions: TransactionInput[] = [];
    const inside = (date: string) => exercice.debut <= date && date <= exercice.fin;
    if (raw.apport_centimes && inside(raw.debut_activite)) {
      transactions.push({ id: "apport", date: raw.debut_activite, label: "Apport de l'exploitant", piece: "APPORT", account: "108000", amount: raw.apport_centimes });
    }
    if (raw.emprunt && inside(raw.emprunt.date)) {
      transactions.push({ id: "deblocage", date: raw.emprunt.date, label: "Debloquage de l'emprunt", piece: "DEBLOCAGE", account: "164000", amount: raw.emprunt.capital_centimes });
    }
    transactions.push(...readCsvMovements(join(folder, exercice.mouvements)));
    return { year: Number(exercice.fin.slice(0, 4)), start: exercice.debut, end: exercice.fin, transactions };
  });
  return { siren: raw.siret.slice(0, 9), activityStart: raw.debut_activite, assets, years };
}

export function firstYearInput(dossier: GoldenDossier): YearInput {
  const first = dossier.years[0]!;
  return {
    siren: dossier.siren,
    year: first.year,
    start: first.start,
    end: first.end,
    activityStart: dossier.activityStart,
    opening: { bank: 0, loan: 0, deposits: 0 },
    assets: dossier.assets,
    transactions: first.transactions,
    carry: { depreciation: [], deficits: [] },
  };
}

export function readExpected(name: string): {
  annees: Record<string, Record<string, unknown>>;
  an_2026?: Record<string, number>;
} {
  return JSON.parse(readFileSync(join(GOLDEN, name, "expected.json"), "utf-8"));
}
