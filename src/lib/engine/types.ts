import type { AssetCategory } from "./components";
import type { ISODate } from "./dates";
import type { Stock } from "./fiscal";
import type { Cents } from "./money";

export interface AssetInput {
  /** Identifiant stable, repris dans la pièce de dotation (DOT-<key>). */
  key: string;
  label: string;
  category: AssetCategory;
  account: string;
  depreciationAccount: string | null;
  gross: Cents;
  durationMonths: number;
  serviceDate: ISODate;
  /** Cumul des amortissements à l'ouverture. Absent : recalculé depuis la mise en service. */
  priorDepreciation?: Cents | null;
  groupLabel?: string;
}

export interface TransactionInput {
  id: string;
  date: ISODate;
  label: string;
  /** Vu de la banque : positif = encaissement, négatif = décaissement. */
  amount: Cents;
  /** Compte PCG. null : à catégoriser, exclue du calcul. "IGNORE" : hors activité. */
  account: string | null;
  piece?: string | null;
}

export interface OpeningInput {
  bank: Cents;
  loan: Cents;
  deposits: Cents;
}

export interface YearInput {
  siren: string;
  year: number;
  start: ISODate;
  end: ISODate;
  /** Début d'activité : si dans l'exercice, c'est le premier exercice (2033-C). */
  activityStart: ISODate;
  opening: OpeningInput;
  assets: readonly AssetInput[];
  transactions: readonly TransactionInput[];
  carry: {
    depreciation: readonly Stock[];
    deficits: readonly Stock[];
  };
}

export const IGNORED_ACCOUNT = "IGNORE";
