/**
 * LMNP au réel simplifié, en centimes entiers. Port du moteur `apply_lmnp` v1.
 *
 * Plafonnement des amortissements : CGI art. 39 C, II. La dotation déductible
 * de l'exercice est plafonnée à l'écart positif entre les recettes et les autres
 * charges déductibles (BOI-BIC-AMT-20-40-10-20). L'excédent est reporté sans
 * limite de durée, sous le même plafond.
 *
 * Déficit : CGI art. 156, I, 1° ter. Le déficit LMNP s'impute sur les bénéfices
 * de même nature des dix années suivantes, jamais sur le revenu global.
 */
import type { Cents } from "./money";

export const TAX_LOSS_HORIZON_YEARS = 10;

export interface Stock {
  originYear: number;
  remaining: Cents;
}

export interface Movement {
  originYear: number;
  amount: Cents;
  remainingAfter: Cents;
}

export interface FiscalSplit {
  income: Cents;
  otherCharges: Cents;
  accountingDepreciation: Cents;
  additions: Cents;
  accountingResult: Cents;
  /** Plafond 39 C : recettes moins autres charges, jamais négatif. */
  capacity: Cents;
  currentDeductible: Cents;
  unusedDepreciation: Cents;
  priorDepreciationUsed: Cents;
  depreciationUses: Movement[];
  fiscalBeforeLosses: Cents;
  priorTaxLossUsed: Cents;
  taxLossUses: Movement[];
  taxLossExpiries: Movement[];
  fiscalResult: Cents;
  taxLoss: Cents;
}

export interface FiscalInput {
  year: number;
  income: Cents;
  otherCharges: Cents;
  depreciation: Cents;
  additions?: Cents;
  depreciationStocks: readonly Stock[];
  taxLossStocks: readonly Stock[];
}

export function lossIsInsideHorizon(originYear: number, currentYear: number): boolean {
  return originYear >= currentYear - TAX_LOSS_HORIZON_YEARS;
}

/** Dernier exercice où un déficit né en `originYear` est imputable. */
export function lossLastYear(originYear: number): number {
  return originYear + TAX_LOSS_HORIZON_YEARS;
}

function byOrigin(stocks: readonly Stock[]): Stock[] {
  return [...stocks].filter((stock) => stock.remaining > 0).sort((a, b) => a.originYear - b.originYear);
}

function consume(stocks: Stock[], budget: Cents): { uses: Movement[]; total: Cents } {
  let left = budget;
  let total = 0;
  const uses: Movement[] = [];
  for (const stock of stocks) {
    if (left <= 0) break;
    const take = Math.min(stock.remaining, left);
    if (take <= 0) continue;
    left -= take;
    total += take;
    uses.push({ originYear: stock.originYear, amount: take, remainingAfter: stock.remaining - take });
  }
  return { uses, total };
}

export function applyLmnp(input: FiscalInput): FiscalSplit {
  const additions = input.additions ?? 0;
  const depreciation = Math.max(0, input.depreciation);
  const capacity = Math.max(0, input.income - (input.otherCharges - additions));
  const currentDeductible = Math.min(depreciation, capacity);
  const unused = depreciation - currentDeductible;
  const prior = consume(byOrigin(input.depreciationStocks), capacity - currentDeductible);
  const deductible = currentDeductible + prior.total;
  const fiscalBeforeLosses = input.income - input.otherCharges - deductible + additions;
  const usable: Stock[] = [];
  const expiries: Movement[] = [];
  for (const stock of byOrigin(input.taxLossStocks)) {
    if (lossIsInsideHorizon(stock.originYear, input.year)) usable.push(stock);
    else expiries.push({ originYear: stock.originYear, amount: stock.remaining, remainingAfter: 0 });
  }
  const losses = consume(usable, Math.max(0, fiscalBeforeLosses));
  const fiscalResult = fiscalBeforeLosses - losses.total;
  return {
    income: input.income,
    otherCharges: input.otherCharges,
    accountingDepreciation: input.depreciation,
    additions,
    accountingResult: input.income - input.otherCharges - input.depreciation,
    capacity,
    currentDeductible,
    unusedDepreciation: unused,
    priorDepreciationUsed: prior.total,
    depreciationUses: prior.uses,
    fiscalBeforeLosses,
    priorTaxLossUsed: losses.total,
    taxLossUses: losses.uses,
    taxLossExpiries: expiries,
    fiscalResult,
    taxLoss: Math.max(0, -fiscalResult),
  };
}

/** Stocks 39 C de clôture : restes des origines antérieures, plus l'excédent de l'année. */
export function depreciationStocksAfter(year: number, stocks: readonly Stock[], split: FiscalSplit): Stock[] {
  const used = new Map(split.depreciationUses.map((move) => [move.originYear, move.amount]));
  const next: Stock[] = [];
  for (const stock of byOrigin(stocks)) {
    const left = stock.remaining - (used.get(stock.originYear) ?? 0);
    if (left > 0) next.push({ originYear: stock.originYear, remaining: left });
  }
  if (split.unusedDepreciation > 0) next.push({ originYear: year, remaining: split.unusedDepreciation });
  return next;
}

/** Déficits de clôture : sans les origines expirées, moins l'imputé, plus le déficit de l'année. */
export function taxLossStocksAfter(year: number, stocks: readonly Stock[], split: FiscalSplit): Stock[] {
  const used = new Map(split.taxLossUses.map((move) => [move.originYear, move.amount]));
  const expired = new Set(split.taxLossExpiries.map((move) => move.originYear));
  const next: Stock[] = [];
  for (const stock of byOrigin(stocks)) {
    if (expired.has(stock.originYear)) continue;
    const left = stock.remaining - (used.get(stock.originYear) ?? 0);
    if (left > 0) next.push({ originYear: stock.originYear, remaining: left });
  }
  if (split.taxLoss > 0) next.push({ originYear: year, remaining: split.taxLoss });
  return next;
}
