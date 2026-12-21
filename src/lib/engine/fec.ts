/**
 * Fichier des écritures comptables (LPF art. L47 A et A47 A-1).
 * 18 zones, tabulation, CR LF, UTF-8 sans BOM, montants à virgule.
 */
import { accountLabel } from "./accounts";
import { compact, formatFrenchDate, type ISODate } from "./dates";
import { JOURNALS, type Entry } from "./ledger";
import { fecAmount } from "./money";

export const FEC_COLUMNS = [
  "JournalCode",
  "JournalLib",
  "EcritureNum",
  "EcritureDate",
  "CompteNum",
  "CompteLib",
  "CompAuxNum",
  "CompAuxLib",
  "PieceRef",
  "PieceDate",
  "EcritureLib",
  "Debit",
  "Credit",
  "EcritureLet",
  "DateLet",
  "ValidDate",
  "Montantdevise",
  "Idevise",
] as const;

export type FecColumn = (typeof FEC_COLUMNS)[number];
export type FecRow = Record<FecColumn, string>;

/** Une zone ne doit ni couper les 18 colonnes, ni être lue comme une formule de tableur. */
export function fecText(value: string): string {
  const cleaned = value.replace(/[\t\r\n]/g, " ");
  if (/^[=+@]/.test(cleaned)) return `'${cleaned}`;
  if (cleaned.startsWith("-") && !/^-[\d\s\u00a0\u202f.,]+$/.test(cleaned)) return `'${cleaned}`;
  return cleaned;
}

export function fecFilename(siren: string, end: ISODate): string {
  return `${siren}FEC${compact(end)}.txt`;
}

export function fecRows(entries: readonly Entry[]): FecRow[] {
  const rows: FecRow[] = [];
  for (const entry of entries) {
    const day = compact(entry.date);
    for (const line of entry.lines) {
      if (line.debit === 0 && line.credit === 0) continue;
      if (line.debit && line.credit) throw new Error("Une ligne FEC n'a pas débit et crédit ensemble.");
      rows.push({
        JournalCode: entry.journal,
        JournalLib: fecText(JOURNALS[entry.journal]),
        EcritureNum: String(entry.number),
        EcritureDate: day,
        CompteNum: line.account,
        CompteLib: fecText(accountLabel(line.account)),
        CompAuxNum: "",
        CompAuxLib: "",
        PieceRef: fecText(entry.piece),
        PieceDate: day,
        EcritureLib: fecText(line.label),
        Debit: fecAmount(line.debit),
        Credit: fecAmount(line.credit),
        EcritureLet: "",
        DateLet: "",
        ValidDate: day,
        Montantdevise: "",
        Idevise: "",
      });
    }
  }
  return rows;
}

export function renderFec(entries: readonly Entry[]): string {
  const header = FEC_COLUMNS.join("\t");
  const body = fecRows(entries).map((item) => FEC_COLUMNS.map((column) => item[column]).join("\t"));
  return [header, ...body].join("\r\n") + "\r\n";
}

const FIELD_MEANINGS: Record<FecColumn, string> = {
  JournalCode: "Code du journal (AN à-nouveaux, BQ banque, VE ventes, AC achats, OD opérations diverses)",
  JournalLib: "Libellé du journal",
  EcritureNum: "Numéro de l'écriture, continu par exercice dans l'ordre chronologique",
  EcritureDate: "Date comptable de l'écriture, AAAAMMJJ",
  CompteNum: "Numéro de compte du plan comptable général",
  CompteLib: "Libellé du compte",
  CompAuxNum: "Compte auxiliaire : non utilisé, vide",
  CompAuxLib: "Libellé auxiliaire : non utilisé, vide",
  PieceRef: "Référence de la pièce justificative",
  PieceDate: "Date de la pièce justificative, AAAAMMJJ",
  EcritureLib: "Libellé de la ligne d'écriture",
  Debit: "Montant au débit, virgule décimale, sans séparateur de milliers",
  Credit: "Montant au crédit, virgule décimale, sans séparateur de milliers",
  EcritureLet: "Lettrage : non utilisé, vide",
  DateLet: "Date de lettrage : non utilisée, vide",
  ValidDate: "Date de validation de l'écriture, AAAAMMJJ",
  Montantdevise: "Montant en devise : non utilisé, vide (euro uniquement)",
  Idevise: "Code devise : non utilisé, vide (euro uniquement)",
};

export interface FecDescriptionInput {
  filename: string;
  siren: string;
  start: ISODate;
  end: ISODate;
  entryCount: number;
  lineCount: number;
  sha256: string;
}

/** Notice descriptive qui accompagne le fichier (A47 A-1). */
export function fecDescription(input: FecDescriptionInput): string {
  const lines = [
    "Description du fichier des écritures comptables (LPF art. L47 A et A47 A-1)",
    "",
    `Fichier : ${input.filename}`,
    `SIREN : ${input.siren}`,
    `Exercice : du ${formatFrenchDate(input.start)} au ${formatFrenchDate(input.end)}`,
    `Écritures : ${input.entryCount} ; lignes : ${input.lineCount}`,
    `Empreinte SHA-256 : ${input.sha256}`,
    "Logiciel : SoloLMNP v2",
    "",
    "Caractéristiques techniques",
    "- Fichier à plat, structure zonée, longueur variable",
    "- Jeu de caractères : UTF-8 (ISO/CEI 10646), sans BOM",
    "- Séparateur de zones : tabulation ; séparateur d'enregistrements : CR LF",
    "- Première ligne : noms des 18 zones",
    "- Montants en euros, deux décimales, virgule décimale, sans signe",
    "- Contenu : écritures de l'exercice, à-nouveaux et inventaire compris,",
    "  hors écritures de centralisation et de solde des comptes de charges et de produits",
    "",
    "Zones, dans l'ordre",
    ...FEC_COLUMNS.map((column, index) => `${(index + 1).toString().padStart(2, " ")}. ${column} : ${FIELD_MEANINGS[column]}`),
  ];
  return lines.join("\r\n") + "\r\n";
}
