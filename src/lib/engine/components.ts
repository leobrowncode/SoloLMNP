/** Ventilation par composants. Grille par défaut reprise du moteur v1, modifiable. */
import type { ISODate } from "./dates";
import { splitBase } from "./depreciation";
import type { Cents } from "./money";

export type AssetCategory =
  | "terrain"
  | "gros_oeuvre"
  | "facade_toiture"
  | "equipements"
  | "agencements"
  | "mobilier"
  | "autre";

export const CATEGORY_LABELS: Record<AssetCategory, string> = {
  terrain: "Terrain",
  gros_oeuvre: "Gros oeuvre",
  facade_toiture: "Façade et toiture",
  equipements: "Équipements techniques",
  agencements: "Agencements",
  mobilier: "Mobilier",
  autre: "Autre immobilisation",
};

export const CATEGORY_ORDER: AssetCategory[] = [
  "terrain",
  "gros_oeuvre",
  "facade_toiture",
  "equipements",
  "agencements",
  "mobilier",
  "autre",
];

export interface GridComponent {
  key: string;
  label: string;
  category: AssetCategory;
  /** Quote-part du bâtiment, en dix-millièmes. */
  ratio: number;
  durationMonths: number;
  account: string;
  depreciationAccount: string;
}

/** Grille `COMPOSANTS_DEFAUT` du moteur v1. Ce n'est pas un barème légal. */
export const DEFAULT_GRID: readonly GridComponent[] = [
  { key: "gros_oeuvre", label: "Gros oeuvre", category: "gros_oeuvre", ratio: 4000, durationMonths: 480, account: "213000", depreciationAccount: "281300" },
  { key: "toiture", label: "Toiture et étanchéité", category: "facade_toiture", ratio: 1000, durationMonths: 300, account: "213500", depreciationAccount: "281350" },
  { key: "facade", label: "Façade et menuiseries", category: "facade_toiture", ratio: 1000, durationMonths: 240, account: "213500", depreciationAccount: "281350" },
  { key: "electricite", label: "Installations électriques", category: "equipements", ratio: 1000, durationMonths: 240, account: "213500", depreciationAccount: "281350" },
  { key: "plomberie", label: "Plomberie et sanitaires", category: "equipements", ratio: 1000, durationMonths: 240, account: "213500", depreciationAccount: "281350" },
  { key: "agencements", label: "Agencements intérieurs", category: "agencements", ratio: 2000, durationMonths: 180, account: "213500", depreciationAccount: "281350" },
];

export const DEFAULT_LAND_RATIO = 1500;
export const DEFAULT_FURNITURE_MONTHS = 84;

export const CATEGORY_DEFAULTS: Record<AssetCategory, { account: string; depreciationAccount: string | null; durationMonths: number }> = {
  terrain: { account: "211000", depreciationAccount: null, durationMonths: 0 },
  gros_oeuvre: { account: "213000", depreciationAccount: "281300", durationMonths: 480 },
  facade_toiture: { account: "213500", depreciationAccount: "281350", durationMonths: 240 },
  equipements: { account: "213500", depreciationAccount: "281350", durationMonths: 240 },
  agencements: { account: "213500", depreciationAccount: "281350", durationMonths: 180 },
  mobilier: { account: "218400", depreciationAccount: "281840", durationMonths: 84 },
  autre: { account: "218300", depreciationAccount: "281830", durationMonths: 36 },
};

export interface AssetDraft {
  key: string;
  label: string;
  category: AssetCategory;
  account: string;
  depreciationAccount: string | null;
  gross: Cents;
  durationMonths: number;
  serviceDate: ISODate;
  groupLabel: string;
}

export interface VentilationInput {
  groupLabel: string;
  serviceDate: ISODate;
  /** Prix du bien hors mobilier, terrain compris. */
  price: Cents;
  /** Frais d'acquisition incorporés (notaire, agence), affectés au bâtiment. */
  fees: Cents;
  /** Valeur du terrain. */
  land: Cents;
  furniture: Cents;
  furnitureMonths: number;
  grid: readonly GridComponent[];
}

/** Terrain, composants du bâtiment (prix - terrain + frais), mobilier. */
export function ventilate(input: VentilationInput): AssetDraft[] {
  const building = input.price - input.land + input.fees;
  if (building < 0) throw new RangeError("Le terrain dépasse le prix du bien.");
  const drafts: AssetDraft[] = [];
  if (input.land > 0) {
    drafts.push({
      key: "terrain",
      label: "Terrain",
      category: "terrain",
      account: "211000",
      depreciationAccount: null,
      gross: input.land,
      durationMonths: 0,
      serviceDate: input.serviceDate,
      groupLabel: input.groupLabel,
    });
  }
  const parts = splitBase(building, input.grid.map((item) => item.ratio));
  input.grid.forEach((item, index) => {
    const gross = parts[index] ?? 0;
    if (gross <= 0) return;
    drafts.push({
      key: item.key,
      label: item.label,
      category: item.category,
      account: item.account,
      depreciationAccount: item.depreciationAccount,
      gross,
      durationMonths: item.durationMonths,
      serviceDate: input.serviceDate,
      groupLabel: input.groupLabel,
    });
  });
  if (input.furniture > 0) {
    drafts.push({
      key: "mobilier",
      label: "Mobilier",
      category: "mobilier",
      account: "218400",
      depreciationAccount: "281840",
      gross: input.furniture,
      durationMonths: input.furnitureMonths,
      serviceDate: input.serviceDate,
      groupLabel: input.groupLabel,
    });
  }
  return drafts;
}
