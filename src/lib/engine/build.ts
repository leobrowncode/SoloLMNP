/** Calcul complet d'un exercice : écritures, fiscal, liasse, FEC, contrôles. */
import { account, BANK_ACCOUNT, BANNED_PREFIXES, DEPOSIT_ACCOUNT, LOAN_ACCOUNT } from "./accounts";
import { CATEGORY_LABELS, type AssetCategory } from "./components";
import { schedule, type ScheduleRow } from "./depreciation";
import {
  applyLmnp,
  depreciationStocksAfter,
  lossLastYear,
  taxLossStocksAfter,
  type FiscalSplit,
  type Stock,
} from "./fiscal";
import { fecFilename, renderFec } from "./fec";
import { validateFec, type FecReport } from "./fec-validate";
import { assetDotation, balances, buildLedger, closingToOpening, priorDepreciation, type Entry } from "./ledger";
import { buildLiasse, type Liasse } from "./liasse";
import type { Cents } from "./money";
import { sirenValid } from "./siren";
import { IGNORED_ACCOUNT, type TransactionInput, type YearInput } from "./types";

export const LMP_THRESHOLD: Cents = 2_300_000;

export type Severity = "error" | "warning" | "ok";

export interface Control {
  code: string;
  severity: Severity;
  title: string;
  detail?: string;
}

export interface AssetLine {
  key: string;
  label: string;
  category: AssetCategory;
  categoryLabel: string;
  account: string;
  gross: Cents;
  durationMonths: number;
  serviceDate: string;
  priorDepreciation: Cents;
  dotation: Cents;
  closingDepreciation: Cents;
  net: Cents;
  schedule: ScheduleRow[];
  groupLabel?: string;
}

export interface ChargeGroup {
  group: string;
  amount: Cents;
  accounts: string[];
}

export interface YearResult {
  input: YearInput;
  entries: Entry[];
  nets: Map<string, Cents>;
  income: Cents;
  revenue: Cents;
  otherCharges: Cents;
  chargesByAccount: Map<string, Cents>;
  chargeGroups: ChargeGroup[];
  depreciation: Cents;
  split: FiscalSplit;
  depreciationStocksOpening: Stock[];
  depreciationStocksClosing: Stock[];
  taxLossStocksOpening: Stock[];
  taxLossStocksClosing: Stock[];
  assets: AssetLine[];
  liasse: Liasse;
  fec: { filename: string; content: string; report: FecReport };
  controls: Control[];
  closing: { bank: Cents; loan: Cents; deposits: Cents; capital: Cents };
  counts: { transactions: number; uncategorized: number; ignored: number; outside: number };
}

function sortStocks(stocks: readonly Stock[]): Stock[] {
  return stocks.filter((stock) => stock.remaining > 0).map((stock) => ({ ...stock })).sort((a, b) => a.originYear - b.originYear);
}

export function computeYear(input: YearInput): YearResult {
  const controls: Control[] = [];
  const outside: TransactionInput[] = [];
  const kept: TransactionInput[] = [];
  let uncategorized = 0;
  let ignored = 0;
  for (const transaction of input.transactions) {
    if (transaction.date < input.start || transaction.date > input.end) {
      outside.push(transaction);
      continue;
    }
    if (!transaction.account) uncategorized += 1;
    else if (transaction.account === IGNORED_ACCOUNT) ignored += 1;
    else if (BANNED_PREFIXES.some((prefix) => transaction.account!.startsWith(prefix))) {
      controls.push({ code: "HORS_PERIMETRE", severity: "error", title: `Compte ${transaction.account} hors périmètre`, detail: "TVA, cession ou plus-value." });
      continue;
    }
    kept.push(transaction);
  }
  const ledgerInput: YearInput = { ...input, transactions: kept };
  const entries = buildLedger(ledgerInput);
  const nets = balances(entries);

  let income = 0;
  let revenue = 0;
  const chargesByAccount = new Map<string, Cents>();
  for (const [accountNumber, net] of nets) {
    if (accountNumber.startsWith("7")) {
      income += -net;
      if (!accountNumber.startsWith("76") && !accountNumber.startsWith("77")) revenue += -net;
    } else if (accountNumber.startsWith("6")) chargesByAccount.set(accountNumber, net);
  }
  let depreciation = 0;
  let otherCharges = 0;
  for (const [accountNumber, amount] of chargesByAccount) {
    if (accountNumber.startsWith("681")) depreciation += amount;
    else otherCharges += amount;
  }
  const groups = new Map<string, ChargeGroup>();
  for (const [accountNumber, amount] of [...chargesByAccount].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (accountNumber.startsWith("681")) continue;
    const name = account(accountNumber)?.group ?? "Autres charges";
    const group = groups.get(name) ?? { group: name, amount: 0, accounts: [] };
    group.amount += amount;
    group.accounts.push(accountNumber);
    groups.set(name, group);
  }
  const chargeGroups = [...groups.values()].sort((a, b) => b.amount - a.amount);

  const depreciationStocksOpening = sortStocks(input.carry.depreciation);
  const taxLossStocksOpening = sortStocks(input.carry.deficits);
  const split = applyLmnp({
    year: input.year,
    income,
    otherCharges,
    depreciation,
    depreciationStocks: depreciationStocksOpening,
    taxLossStocks: taxLossStocksOpening,
  });
  const depreciationStocksClosing = depreciationStocksAfter(input.year, depreciationStocksOpening, split);
  const taxLossStocksClosing = taxLossStocksAfter(input.year, taxLossStocksOpening, split);

  const firstExercise = input.activityStart >= input.start;
  const liasse = buildLiasse({
    year: input.year,
    start: input.start,
    end: input.end,
    firstExercise,
    nets,
    split,
    assets: input.assets,
    depreciationStocksOpening,
    taxLossStocksOpening,
    entries,
  });

  const content = renderFec(entries);
  const report = validateFec(content, input.start, input.end);
  const filename = fecFilename(input.siren || "000000000", input.end);

  const assets: AssetLine[] = input.assets.map((asset) => {
    const prior = priorDepreciation(asset, input.start);
    const current = asset.serviceDate > input.end ? 0 : assetDotation(asset, input.start, input.end);
    return {
      key: asset.key,
      label: asset.label,
      category: asset.category,
      categoryLabel: CATEGORY_LABELS[asset.category],
      account: asset.account,
      gross: asset.gross,
      durationMonths: asset.durationMonths,
      serviceDate: asset.serviceDate,
      priorDepreciation: prior,
      dotation: current,
      closingDepreciation: prior + current,
      net: asset.gross - prior - current,
      schedule: asset.depreciationAccount ? schedule({ base: asset.gross, durationMonths: asset.durationMonths, serviceDate: asset.serviceDate }) : [],
      groupLabel: asset.groupLabel,
    };
  });

  const closing = {
    bank: nets.get(BANK_ACCOUNT) ?? 0,
    loan: 0 - (nets.get(LOAN_ACCOUNT) ?? 0),
    deposits: 0 - (nets.get(DEPOSIT_ACCOUNT) ?? 0),
    capital: 0 - (closingToOpening(nets).get("108000") ?? 0),
  };

  controls.push(...collectControls({ input, kept, outside, uncategorized, liasse, report, revenue, split, taxLossStocksClosing, closing, assets }));
  return {
    input,
    entries,
    nets,
    income,
    revenue,
    otherCharges,
    chargesByAccount,
    chargeGroups,
    depreciation,
    split,
    depreciationStocksOpening,
    depreciationStocksClosing,
    taxLossStocksOpening,
    taxLossStocksClosing,
    assets,
    liasse,
    fec: { filename, content, report },
    controls,
    closing,
    counts: { transactions: input.transactions.length, uncategorized, ignored, outside: outside.length },
  };
}

interface ControlContext {
  input: YearInput;
  kept: TransactionInput[];
  outside: TransactionInput[];
  uncategorized: number;
  liasse: Liasse;
  report: FecReport;
  revenue: Cents;
  split: FiscalSplit;
  taxLossStocksClosing: Stock[];
  closing: { bank: Cents; loan: Cents };
  assets: AssetLine[];
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function collectControls(context: ControlContext): Control[] {
  const { input, liasse, report } = context;
  const out: Control[] = [];
  const bilanError = liasse.errors.find((item) => item.code === "BILAN_2033A");
  out.push(
    bilanError
      ? { code: "BILAN", severity: "error", title: "Bilan déséquilibré", detail: bilanError.message }
      : { code: "BILAN", severity: "ok", title: "Bilan équilibré" },
  );
  const gap = liasse.errors.find((item) => item.code === "ECART_IMMOBILISATIONS");
  out.push(
    gap
      ? { code: "IMMOBILISATIONS", severity: "error", title: "Écart sur les immobilisations", detail: gap.message }
      : { code: "IMMOBILISATIONS", severity: "ok", title: "Registre des immobilisations cohérent" },
  );
  for (const item of liasse.errors.filter((issue) => issue.code === "NET_NEGATIF")) {
    out.push({ code: item.code, severity: "error", title: "Valeur nette négative", detail: item.message });
  }
  out.push(
    report.valid
      ? { code: "FEC", severity: "ok", title: "FEC conforme aux contrôles A47 A-1" }
      : { code: "FEC", severity: "error", title: "FEC non conforme", detail: report.blocking.slice(0, 3).map((item) => item.message).join(" ") },
  );
  if (!sirenValid(input.siren)) {
    out.push({ code: "SIREN", severity: "error", title: "SIREN manquant ou invalide", detail: "Requis sur la 2031 et dans le nom du FEC." });
  }
  if (context.outside.length) {
    out.push({ code: "HORS_EXERCICE", severity: "error", title: `${context.outside.length} transaction(s) hors exercice`, detail: "Exclues du calcul." });
  }
  if (context.uncategorized) {
    out.push({ code: "A_CATEGORISER", severity: "warning", title: `${context.uncategorized} transaction(s) à catégoriser`, detail: "Exclues du calcul tant qu'elles n'ont pas de compte." });
  }
  if (input.transactions.length === 0) {
    out.push({ code: "AUCUNE_TRANSACTION", severity: "warning", title: "Aucune transaction saisie" });
  }
  if (input.assets.length === 0) {
    out.push({ code: "AUCUNE_IMMOBILISATION", severity: "warning", title: "Aucune immobilisation" });
  }
  const rentMonths = new Set(context.kept.filter((item) => item.account?.startsWith("706") && item.amount > 0).map((item) => Number(item.date.slice(5, 7))));
  const startMonth = Number((input.activityStart > input.start ? input.activityStart : input.start).slice(5, 7));
  const endMonth = Number(input.end.slice(5, 7));
  const missing: string[] = [];
  for (let month = startMonth; month <= endMonth; month += 1) if (!rentMonths.has(month)) missing.push(MONTHS[month - 1]!);
  if (input.transactions.length > 0 && missing.length > 0) {
    out.push({ code: "LOYERS_MANQUANTS", severity: "warning", title: `Mois sans loyer : ${missing.join(", ")}` });
  }
  if (context.closing.bank < 0) {
    out.push({ code: "BANQUE_NEGATIVE", severity: "warning", title: "Trésorerie de clôture négative", detail: "Saisir un apport au compte de l'exploitant (108) si des charges ont été payées sur un compte personnel." });
  }
  if (input.opening.loan > 0 && !context.kept.some((item) => item.account === LOAN_ACCOUNT && item.amount < 0)) {
    out.push({ code: "EMPRUNT", severity: "warning", title: "Aucun remboursement de capital saisi", detail: "Ventiler les échéances d'emprunt : capital (164), intérêts (661), assurance (616)." });
  }
  if (context.revenue > LMP_THRESHOLD) {
    out.push({ code: "SEUIL_LMP", severity: "warning", title: "Recettes au-dessus de 23 000 EUR", detail: "Statut LMP si les recettes dépassent aussi les autres revenus d'activité du foyer." });
  } else {
    out.push({ code: "SEUIL_LMP", severity: "ok", title: "Recettes sous le seuil LMP de 23 000 EUR" });
  }
  for (const stock of context.taxLossStocksClosing) {
    if (lossLastYear(stock.originYear) === input.year) {
      out.push({ code: "DEFICIT_EXPIRE", severity: "warning", title: `Déficit ${stock.originYear} perdu après ${input.year}` });
    }
  }
  for (const move of context.split.taxLossExpiries) {
    out.push({ code: "DEFICIT_PERIME", severity: "warning", title: `Déficit ${move.originYear} périmé`, detail: "Plus de dix ans : il n'est plus imputable." });
  }
  for (const asset of context.assets) {
    if (asset.net < 0 || asset.priorDepreciation > asset.gross) {
      out.push({ code: "AMORTISSEMENT_EXCESSIF", severity: "error", title: `${asset.label} : amortissements supérieurs à la valeur brute` });
    }
  }
  return out;
}

/** Reports d'ouverture de l'exercice suivant (continuité N vers N+1). */
export function nextYearInput(result: YearResult, next: { year: number; start: string; end: string; transactions: TransactionInput[] }): YearInput {
  return {
    siren: result.input.siren,
    year: next.year,
    start: next.start,
    end: next.end,
    activityStart: result.input.activityStart,
    opening: result.closing,
    assets: result.input.assets.map((asset) =>
      asset.priorDepreciation === null || asset.priorDepreciation === undefined
        ? asset
        : { ...asset, priorDepreciation: priorDepreciation(asset, result.input.start) + assetDotation(asset, result.input.start, result.input.end) },
    ),
    transactions: next.transactions,
    carry: { depreciation: result.depreciationStocksClosing, deficits: result.taxLossStocksClosing },
  };
}
