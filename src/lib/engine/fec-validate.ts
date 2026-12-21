/**
 * Contrôles du FEC : article A47 A-1 du LPF et contrôles bloquants publiés de
 * Test Compta Demat (DGFiP). L'outil officiel est un exécutable Windows : il n'est
 * pas lancé ici, ses règles sont rejouées.
 */
import type { ISODate } from "./dates";
import { FEC_COLUMNS, type FecColumn } from "./fec";

export interface FecIssue {
  code: string;
  message: string;
}

export interface FecReport {
  valid: boolean;
  blocking: FecIssue[];
  warnings: FecIssue[];
  lineCount: number;
  entryCount: number;
  totalDebit: number;
  totalCredit: number;
}

const REQUIRED: FecColumn[] = ["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "EcritureLib", "Debit", "Credit", "ValidDate"];
const PAIRS: [FecColumn, FecColumn, string][] = [
  ["CompAuxNum", "CompAuxLib", "AUXILIAIRE"],
  ["EcritureLet", "DateLet", "LETTRAGE"],
  ["Montantdevise", "Idevise", "DEVISE"],
];

function parseAmount(value: string): number | null {
  const match = /^(\d+),(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 100 + Number(match[2]);
}

function parseDate(value: string): ISODate | null {
  if (!/^\d{8}$/.test(value)) return null;
  const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

export function validateFec(payload: Uint8Array | string, start: ISODate, end: ISODate): FecReport {
  const blocking: FecIssue[] = [];
  const warnings: FecIssue[] = [];
  let text: string;
  if (typeof payload === "string") {
    text = payload;
  } else {
    if (payload[0] === 0xef && payload[1] === 0xbb && payload[2] === 0xbf) {
      blocking.push({ code: "BOM", message: "Le FEC commence par un BOM UTF-8." });
    }
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    } catch {
      blocking.push({ code: "ENCODAGE", message: "Le FEC n'est pas de l'UTF-8." });
      return { valid: false, blocking, warnings, lineCount: 0, entryCount: 0, totalDebit: 0, totalCredit: 0 };
    }
  }
  if (!text.includes("\r\n") || text.replaceAll("\r\n", "").includes("\n")) {
    blocking.push({ code: "SEPARATEUR", message: "Les enregistrements sont séparés par CR LF." });
  }
  let lines = text.split("\r\n");
  if (lines.at(-1) === "") lines = lines.slice(0, -1);
  if (lines.length === 0 || lines[0] !== FEC_COLUMNS.join("\t")) {
    blocking.push({ code: "ENTETE", message: "En-tête absent ou pas dans l'ordre A47 A-1." });
    return { valid: false, blocking, warnings, lineCount: 0, entryCount: 0, totalDebit: 0, totalCredit: 0 };
  }
  const groups = new Map<string, { journal: Set<string>; date: Set<string>; debit: number; credit: number; firstLine: number }>();
  const order: string[] = [];
  let totalDebit = 0;
  let totalCredit = 0;
  let hasOpening = false;
  lines.slice(1).forEach((raw, offset) => {
    const index = offset + 2;
    const cells = raw.split("\t");
    if (cells.length !== FEC_COLUMNS.length) {
      blocking.push({ code: "COLONNES", message: `Ligne ${index} : 18 champs attendus, ${cells.length} trouvés.` });
      return;
    }
    const row = Object.fromEntries(FEC_COLUMNS.map((column, position) => [column, cells[position] ?? ""])) as Record<FecColumn, string>;
    for (const name of REQUIRED) {
      if (!row[name]) blocking.push({ code: "OBLIGATOIRE", message: `Ligne ${index} : ${name} vide.` });
    }
    for (const field of ["EcritureDate", "PieceDate", "ValidDate"] as const) {
      if (row[field] && parseDate(row[field]) === null) blocking.push({ code: "DATE", message: `Ligne ${index} : ${field} invalide.` });
    }
    const debit = parseAmount(row.Debit);
    const credit = parseAmount(row.Credit);
    if ((row.Debit && debit === null) || (row.Credit && credit === null)) {
      blocking.push({ code: "MONTANT", message: `Ligne ${index} : montant hors format virgule.` });
    }
    if (debit && credit) warnings.push({ code: "DEUX_SENS", message: `Ligne ${index} : débit et crédit tous deux renseignés.` });
    else if (debit === 0 && credit === 0) warnings.push({ code: "MONTANT_NUL", message: `Ligne ${index} : débit et crédit nuls.` });
    const day = parseDate(row.EcritureDate);
    if (day !== null && (day < start || day > end)) blocking.push({ code: "HORS_EXERCICE", message: `Ligne ${index} hors exercice.` });
    for (const [left, right, code] of PAIRS) {
      if (Boolean(row[left]) !== Boolean(row[right])) blocking.push({ code, message: `Ligne ${index} : ${left} et ${right} vont ensemble.` });
    }
    if (row.JournalCode === "AN") hasOpening = true;
    totalDebit += debit ?? 0;
    totalCredit += credit ?? 0;
    let group = groups.get(row.EcritureNum);
    if (!group) {
      group = { journal: new Set(), date: new Set(), debit: 0, credit: 0, firstLine: index };
      groups.set(row.EcritureNum, group);
      order.push(row.EcritureNum);
    } else if (order.at(-1) !== row.EcritureNum) {
      blocking.push({ code: "ECRITURE_SCINDEE", message: `Écriture ${row.EcritureNum} : lignes non contiguës.` });
    }
    group.journal.add(row.JournalCode);
    group.date.add(row.EcritureDate);
    group.debit += debit ?? 0;
    group.credit += credit ?? 0;
  });
  let previousDate: string | null = null;
  order.forEach((number, position) => {
    const group = groups.get(number)!;
    if (group.debit !== group.credit) blocking.push({ code: "DESEQUILIBRE", message: `Écriture ${number} déséquilibrée.` });
    if (group.journal.size > 1 || group.date.size > 1) {
      blocking.push({ code: "ECRITURE_HETEROGENE", message: `Écriture ${number} : journal ou date incohérent.` });
    }
    if (number !== String(position + 1)) {
      blocking.push({ code: "NUMEROTATION", message: `Écriture ${number} : numérotation non continue (attendu ${position + 1}).` });
    }
    const date = [...group.date][0] ?? null;
    if (date && previousDate && date < previousDate) {
      blocking.push({ code: "ORDRE", message: `Écriture ${number} : la date recule par rapport à la précédente.` });
    }
    if (date) previousDate = date;
  });
  if (totalDebit !== totalCredit) blocking.push({ code: "BALANCE", message: "Total des débits différent du total des crédits." });
  if (order.length > 0 && !hasOpening) warnings.push({ code: "AN_ABSENT", message: "Pas d'à-nouveaux. Attendu seulement au premier exercice." });
  return { valid: blocking.length === 0, blocking, warnings, lineCount: lines.length - 1, entryCount: order.length, totalDebit, totalCredit };
}
