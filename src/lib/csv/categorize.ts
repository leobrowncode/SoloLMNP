/** Catégorisation automatique par mots-clés. Les règles de l'utilisateur passent avant. */
import type { Cents } from "@/lib/engine/money";

export interface CategoryRule {
  pattern: string;
  account: string;
  /** "in" : encaissements seulement, "out" : décaissements seulement. */
  direction?: "in" | "out" | "any";
}

export const DEFAULT_RULES: readonly CategoryRule[] = [
  { pattern: "loyer|locataire|coloc|chambre", account: "706000", direction: "in" },
  { pattern: "depot de garantie|caution", account: "165000", direction: "any" },
  { pattern: "\\bpret\\b|echeance|credit immo", account: "164000", direction: "out" },
  { pattern: "edf|engie|totalenergies|electricite|ekwateur|gaz", account: "606100", direction: "out" },
  { pattern: "\\beau\\b|suez|veolia|\\bsaur\\b", account: "606100", direction: "out" },
  { pattern: "free|orange|sfr|bouygues|sosh|red by|fibre|internet|box", account: "626000", direction: "out" },
  { pattern: "syndic|copro|foncia|citya|nexity|square habitat", account: "614000", direction: "out" },
  { pattern: "taxe fonciere|impot foncier|dgfip tf", account: "635120", direction: "out" },
  { pattern: "\\bcfe\\b|cotisation fonciere", account: "635110", direction: "out" },
  { pattern: "assurance|pno|axa|maif|macif|allianz|mma|groupama|matmut|cardif", account: "616000", direction: "out" },
  { pattern: "plombier|electricien|artisan|depannage|reparation|serrurier|chaudiere", account: "615200", direction: "out" },
  { pattern: "menage|nettoyage|pressing", account: "615000", direction: "out" },
  { pattern: "comptab|expert|cga|oga|logiciel|jedeclare", account: "622600", direction: "out" },
  { pattern: "agence|gestion locative|frais de gestion", account: "622000", direction: "out" },
  { pattern: "leboncoin|seloger|annonce", account: "623000", direction: "out" },
  { pattern: "ikea|leroy merlin|castorama|darty|boulanger|amazon|\\bbut\\b|conforama|maisons du monde", account: "606300", direction: "out" },
  { pattern: "frais|cotisation carte|tenue de compte|commission|agios", account: "627000", direction: "out" },
];

export function normalizeLabel(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function matches(rule: CategoryRule, label: string, amount: Cents): boolean {
  const direction = rule.direction ?? "any";
  if (direction === "in" && amount <= 0) return false;
  if (direction === "out" && amount >= 0) return false;
  try {
    return new RegExp(rule.pattern, "i").test(label);
  } catch {
    return label.includes(normalizeLabel(rule.pattern));
  }
}

export function categorize(label: string, amount: Cents, userRules: readonly CategoryRule[] = []): string | null {
  const text = normalizeLabel(label);
  for (const rule of [...userRules, ...DEFAULT_RULES]) {
    if (matches({ ...rule, pattern: normalizeLabel(rule.pattern) }, text, amount)) return rule.account;
  }
  return null;
}
