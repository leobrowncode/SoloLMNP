/** Écritures dérivées du dossier. Partie double, centimes, jamais saisies à la main. */
import { BANK_ACCOUNT, CAPITAL_ACCOUNT, DEPOSIT_ACCOUNT, DOTATION_ACCOUNT, LOAN_ACCOUNT } from "./accounts";
import { compact, type ISODate } from "./dates";
import { cumulativeBefore, dotation } from "./depreciation";
import type { Cents } from "./money";
import { IGNORED_ACCOUNT, type AssetInput, type YearInput } from "./types";

export type JournalCode = "AN" | "OD" | "BQ" | "AC" | "VE";

export const JOURNALS: Record<JournalCode, string> = {
  AN: "À-nouveaux",
  OD: "Opérations diverses",
  BQ: "Banque",
  AC: "Achats",
  VE: "Ventes",
};

export interface Line {
  account: string;
  label: string;
  debit: Cents;
  credit: Cents;
}

export interface Entry {
  number: number;
  journal: JournalCode;
  date: ISODate;
  piece: string;
  label: string;
  lines: Line[];
  /** Transaction d'origine, s'il y en a une. */
  sourceId?: string;
}

interface Draft extends Omit<Entry, "number"> {
  phase: number;
  order: number;
}

export class LedgerError extends Error {}

export function priorDepreciation(asset: AssetInput, start: ISODate): Cents {
  if (asset.priorDepreciation !== undefined && asset.priorDepreciation !== null) return asset.priorDepreciation;
  return cumulativeBefore({ base: asset.gross, durationMonths: asset.durationMonths, serviceDate: asset.serviceDate }, start);
}

export function assetDotation(asset: AssetInput, start: ISODate, end: ISODate): Cents {
  if (!asset.depreciationAccount) return 0;
  const plan = { base: asset.gross, durationMonths: asset.durationMonths, serviceDate: asset.serviceDate };
  const prior = priorDepreciation(asset, start);
  const computed = dotation(plan, start, end);
  // Un cumul saisi à la main ne doit jamais faire dépasser la base.
  return Math.max(0, Math.min(computed, asset.gross - prior));
}

/** Soldes débit moins crédit par compte, sans les comptes soldés. */
export function balances(entries: readonly Entry[]): Map<string, Cents> {
  const nets = new Map<string, Cents>();
  for (const entry of entries) {
    for (const line of entry.lines) {
      nets.set(line.account, (nets.get(line.account) ?? 0) + line.debit - line.credit);
    }
  }
  for (const [accountNumber, net] of nets) if (net === 0) nets.delete(accountNumber);
  return nets;
}

function signedLine(accountNumber: string, label: string, net: Cents): Line {
  return net >= 0
    ? { account: accountNumber, label, debit: net, credit: 0 }
    : { account: accountNumber, label, debit: 0, credit: -net };
}

/** Solde d'ouverture : immobilisations en service, banque, emprunt, dépôts, 108 en contrepartie. */
export function openingBalances(input: YearInput): Map<string, Cents> {
  const nets = new Map<string, Cents>();
  const add = (accountNumber: string, amount: Cents) => {
    if (amount) nets.set(accountNumber, (nets.get(accountNumber) ?? 0) + amount);
  };
  for (const asset of input.assets) {
    if (asset.serviceDate >= input.start) continue;
    add(asset.account, asset.gross);
    if (asset.depreciationAccount) add(asset.depreciationAccount, -priorDepreciation(asset, input.start));
  }
  add(BANK_ACCOUNT, input.opening.bank);
  add(LOAN_ACCOUNT, -input.opening.loan);
  add(DEPOSIT_ACCOUNT, -input.opening.deposits);
  let total = 0;
  for (const net of nets.values()) total += net;
  add(CAPITAL_ACCOUNT, -total);
  for (const [accountNumber, net] of nets) if (net === 0) nets.delete(accountNumber);
  return nets;
}

function journalFor(accountNumber: string): JournalCode {
  if (accountNumber.startsWith("5") || accountNumber.startsWith("16")) return "BQ";
  if (accountNumber.startsWith("1")) return "OD";
  return accountNumber.startsWith("7") ? "VE" : "AC";
}

function transactionPhase(accountNumber: string, amount: Cents): number {
  if (accountNumber === CAPITAL_ACCOUNT && amount > 0) return 1;
  if (accountNumber === LOAN_ACCOUNT && amount > 0) return 2;
  return 4;
}

export function buildLedger(input: YearInput): Entry[] {
  const drafts: Draft[] = [];
  const opening = openingBalances(input);
  if (opening.size > 0) {
    const lines = [...opening.keys()].sort().map((accountNumber) => signedLine(accountNumber, "À-nouveaux", opening.get(accountNumber)!));
    drafts.push({ phase: 0, order: 0, journal: "AN", date: input.start, piece: "AN", label: "À-nouveaux", lines });
  }
  const acquisitions = new Map<ISODate, AssetInput[]>();
  for (const asset of input.assets) {
    if (asset.serviceDate < input.start || asset.serviceDate > input.end || asset.gross <= 0) continue;
    const group = acquisitions.get(asset.serviceDate) ?? [];
    group.push(asset);
    acquisitions.set(asset.serviceDate, group);
  }
  const several = acquisitions.size > 1;
  [...acquisitions.keys()].sort().forEach((date, index) => {
    const assets = acquisitions.get(date)!;
    const lines: Line[] = assets.map((asset) => ({ account: asset.account, label: asset.label, debit: asset.gross, credit: 0 }));
    const total = assets.reduce((acc, asset) => acc + asset.gross, 0);
    const label = assets[0]?.groupLabel ? `Acquisition ${assets[0].groupLabel}` : "Acquisition du bien";
    lines.push({ account: BANK_ACCOUNT, label, debit: 0, credit: total });
    drafts.push({ phase: 3, order: index, journal: "OD", date, piece: several ? `ACQ-${compact(date)}` : "ACQ", label, lines });
  });
  input.transactions.forEach((transaction, order) => {
    const accountNumber = transaction.account;
    if (!accountNumber || accountNumber === IGNORED_ACCOUNT || transaction.amount === 0) return;
    if (transaction.date < input.start || transaction.date > input.end) {
      throw new LedgerError(`La transaction du ${transaction.date} est hors de l'exercice.`);
    }
    const amount = Math.abs(transaction.amount);
    const label = transaction.label;
    const lines: Line[] =
      transaction.amount < 0
        ? [
            { account: accountNumber, label, debit: amount, credit: 0 },
            { account: BANK_ACCOUNT, label, debit: 0, credit: amount },
          ]
        : [
            { account: accountNumber, label, debit: 0, credit: amount },
            { account: BANK_ACCOUNT, label, debit: amount, credit: 0 },
          ];
    drafts.push({
      phase: transactionPhase(accountNumber, transaction.amount),
      order,
      journal: journalFor(accountNumber),
      date: transaction.date,
      piece: transaction.piece || `T${transaction.id}`,
      label,
      lines,
      sourceId: transaction.id,
    });
  });
  input.assets.forEach((asset, order) => {
    const amount = assetDotation(asset, input.start, input.end);
    if (amount <= 0 || !asset.depreciationAccount) return;
    const label = `Dotation ${asset.label}`;
    drafts.push({
      phase: 5,
      order,
      journal: "OD",
      date: input.end,
      piece: `DOT-${asset.key}`,
      label,
      lines: [
        { account: DOTATION_ACCOUNT, label, debit: amount, credit: 0 },
        { account: asset.depreciationAccount, label, debit: 0, credit: amount },
      ],
    });
  });
  drafts.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.phase - b.phase || a.order - b.order));
  const entries = drafts.map(({ phase: _phase, order: _order, ...rest }, index) => ({ ...rest, number: index + 1 }));
  for (const entry of entries) {
    const debit = entry.lines.reduce((acc, line) => acc + line.debit, 0);
    const credit = entry.lines.reduce((acc, line) => acc + line.credit, 0);
    if (debit !== credit || entry.lines.length === 0) throw new LedgerError(`Écriture ${entry.number} déséquilibrée.`);
  }
  return entries;
}

/** Bilan d'ouverture suivant : classes 6 et 7 soldées, résultat viré au 108. */
export function closingToOpening(nets: Map<string, Cents>): Map<string, Cents> {
  let result = 0;
  const next = new Map<string, Cents>();
  for (const [accountNumber, net] of nets) {
    if (accountNumber.startsWith("6") || accountNumber.startsWith("7")) result += net;
    else next.set(accountNumber, net);
  }
  next.set(CAPITAL_ACCOUNT, (next.get(CAPITAL_ACCOUNT) ?? 0) + result);
  for (const [accountNumber, net] of next) if (net === 0) next.delete(accountNumber);
  return next;
}
