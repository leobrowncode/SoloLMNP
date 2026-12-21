/** Relevé bancaire : en-tête, mapping des colonnes, lignes normalisées, doublons. */
import { parseAmount, type Cents } from "@/lib/engine/money";
import { decodeBytes, detectSeparator, parseCsv, type Encoding, type Separator } from "./parse";

export interface ColumnMapping {
  date: number;
  label: number;
  /** Colonne unique signée, ou -1. */
  amount: number;
  debit: number;
  credit: number;
}

export interface BankTable {
  encoding: Encoding;
  separator: Separator;
  headerIndex: number;
  headers: string[];
  rows: string[][];
}

export interface BankRow {
  line: number;
  date: string | null;
  label: string;
  amount: Cents | null;
  errors: string[];
}

const DATE_PATTERNS: { regex: RegExp; build: (match: RegExpExecArray) => [number, number, number] }[] = [
  { regex: /^(\d{4})-(\d{1,2})-(\d{1,2})/, build: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  { regex: /^(\d{4})\/(\d{1,2})\/(\d{1,2})/, build: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  { regex: /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/, build: (m) => [Number(m[3]), Number(m[2]), Number(m[1])] },
  { regex: /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})(?!\d)/, build: (m) => [2000 + Number(m[3]), Number(m[2]), Number(m[1])] },
];

export function parseBankDate(value: string): string | null {
  const text = value.trim();
  for (const pattern of DATE_PATTERNS) {
    const match = pattern.regex.exec(text);
    if (!match) continue;
    const [y, m, d] = pattern.build(match);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  return null;
}

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Première ligne qui ressemble à un en-tête : une cellule « date » et au moins trois colonnes. */
export function findHeader(rows: string[][]): number {
  for (let index = 0; index < Math.min(rows.length, 40); index += 1) {
    const cells = rows[index]!.map(normalizeHeader);
    if (cells.length >= 3 && cells.some((cell) => /\bdate\b/.test(cell)) && !cells.some((cell) => parseBankDate(cell))) return index;
  }
  const firstData = rows.findIndex((cells) => cells.some((cell) => parseBankDate(cell)));
  return firstData > 0 ? firstData - 1 : -1;
}

export function guessMapping(headers: string[], sample: string[][]): ColumnMapping {
  const names = headers.map(normalizeHeader);
  const find = (patterns: RegExp[], exclude: RegExp[] = []) => {
    for (const pattern of patterns) {
      const index = names.findIndex((name) => pattern.test(name) && !exclude.some((item) => item.test(name)));
      if (index >= 0) return index;
    }
    return -1;
  };
  let date = find([/date (d')?op/, /date comptable/, /^date$/, /date/], [/valeur/]);
  if (date < 0) date = find([/date/]);
  const label = find([/libelle/, /description/, /intitule/, /detail/, /motif/, /operation/, /label/], [/date/]);
  const debit = find([/debit/]);
  const credit = find([/credit/]);
  const amount = debit >= 0 && credit >= 0 ? -1 : find([/montant/, /amount/, /somme/, /valeur/], [/date/]);
  if (date < 0 && sample[0]) date = sample[0].findIndex((cell) => parseBankDate(cell));
  return { date, label, amount, debit, credit };
}

export function readBankFile(bytes: Uint8Array): BankTable {
  const { text, encoding } = decodeBytes(bytes);
  return readBankText(text, encoding);
}

export function readBankText(text: string, encoding: Encoding = "utf-8"): BankTable {
  const separator = detectSeparator(text);
  const all = parseCsv(text, separator);
  const headerIndex = findHeader(all);
  const headers = headerIndex >= 0 ? all[headerIndex]! : (all[0] ?? []).map((_, index) => `Colonne ${index + 1}`);
  const rows = all.slice(headerIndex + 1).filter((cells) => cells.some((cell) => cell.trim() !== ""));
  return { encoding, separator, headerIndex, headers, rows };
}

export function mapRows(table: BankTable, mapping: ColumnMapping): BankRow[] {
  return table.rows.map((cells, index) => {
    const errors: string[] = [];
    const date = mapping.date >= 0 ? parseBankDate(cells[mapping.date] ?? "") : null;
    if (!date) errors.push("Date illisible");
    const label = (mapping.label >= 0 ? cells[mapping.label] ?? "" : "").replace(/\s+/g, " ").trim();
    if (!label) errors.push("Libellé vide");
    let amount: Cents | null = null;
    if (mapping.amount >= 0) {
      amount = parseAmount(cells[mapping.amount] ?? "");
    } else if (mapping.debit >= 0 || mapping.credit >= 0) {
      const debitText = mapping.debit >= 0 ? cells[mapping.debit] ?? "" : "";
      const creditText = mapping.credit >= 0 ? cells[mapping.credit] ?? "" : "";
      const debit = debitText ? parseAmount(debitText) : 0;
      const credit = creditText ? parseAmount(creditText) : 0;
      amount = debit === null || credit === null ? null : Math.abs(credit) - Math.abs(debit);
    }
    if (amount === null) errors.push("Montant illisible");
    else if (amount === 0) errors.push("Montant nul");
    return { line: table.headerIndex + 2 + index, date, label, amount, errors };
  });
}

export interface ExistingLine {
  date: string;
  amount: Cents;
}

/** Lignes telles qu'elles figurent sur le relevé : une ligne ventilée compte une seule fois, pour son montant d'origine. */
export function bankLines(rows: readonly { date: string; amount: Cents; groupId: string | null; sourceAmount: Cents | null }[]): ExistingLine[] {
  const seen = new Set<string>();
  const lines: ExistingLine[] = [];
  for (const row of rows) {
    if (row.groupId) {
      if (seen.has(row.groupId)) continue;
      seen.add(row.groupId);
      lines.push({ date: row.date, amount: row.sourceAmount ?? row.amount });
    } else lines.push({ date: row.date, amount: row.amount });
  }
  return lines;
}

/**
 * Doublons par multiplicité (date, montant) : si la base contient déjà deux lignes
 * du 03/01 à +595,00, les deux premières lignes identiques du fichier sont des doublons.
 */
export function markDuplicates(rows: readonly { date: string | null; amount: Cents | null }[], existing: readonly ExistingLine[]): boolean[] {
  const counts = new Map<string, number>();
  for (const item of existing) {
    const key = `${item.date}|${item.amount}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return rows.map((row) => {
    if (!row.date || row.amount === null) return false;
    const key = `${row.date}|${row.amount}`;
    const left = counts.get(key) ?? 0;
    if (left > 0) {
      counts.set(key, left - 1);
      return true;
    }
    return false;
  });
}
