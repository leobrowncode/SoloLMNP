/** Plan de comptes LMNP réduit (PCG). Le libellé sert aussi de CompteLib dans le FEC. */
export type AccountKind = "recette" | "charge" | "financement" | "immobilisation" | "amortissement" | "tresorerie" | "dotation";

export interface Account {
  number: string;
  label: string;
  kind: AccountKind;
  group: string;
}

export const ACCOUNTS: readonly Account[] = [
  { number: "706000", label: "Loyers meublés", kind: "recette", group: "Loyers" },
  { number: "708000", label: "Charges refacturées aux locataires", kind: "recette", group: "Loyers" },
  { number: "758000", label: "Produits divers de gestion", kind: "recette", group: "Autres produits" },
  { number: "768000", label: "Produits financiers", kind: "recette", group: "Autres produits" },
  { number: "606100", label: "Eau, électricité, énergie", kind: "charge", group: "Énergie et eau" },
  { number: "606300", label: "Petit équipement et fournitures", kind: "charge", group: "Petit équipement" },
  { number: "614000", label: "Charges de copropriété", kind: "charge", group: "Copropriété" },
  { number: "615000", label: "Entretien et ménage", kind: "charge", group: "Entretien" },
  { number: "615200", label: "Réparations du logement", kind: "charge", group: "Entretien" },
  { number: "616000", label: "Assurances (PNO, emprunteur)", kind: "charge", group: "Assurances" },
  { number: "622000", label: "Frais de gestion locative", kind: "charge", group: "Honoraires et gestion" },
  { number: "622600", label: "Honoraires et logiciel comptable", kind: "charge", group: "Honoraires et gestion" },
  { number: "623000", label: "Annonces et publicité", kind: "charge", group: "Honoraires et gestion" },
  { number: "625100", label: "Frais de déplacement", kind: "charge", group: "Divers" },
  { number: "626000", label: "Internet et télécommunications", kind: "charge", group: "Internet" },
  { number: "627000", label: "Frais bancaires", kind: "charge", group: "Frais bancaires" },
  { number: "635000", label: "Autres impôts et taxes", kind: "charge", group: "Impôts et taxes" },
  { number: "635110", label: "Cotisation foncière des entreprises", kind: "charge", group: "Impôts et taxes" },
  { number: "635120", label: "Taxe foncière", kind: "charge", group: "Impôts et taxes" },
  { number: "661000", label: "Intérêts d'emprunt", kind: "charge", group: "Intérêts d'emprunt" },
  { number: "108000", label: "Compte de l'exploitant", kind: "financement", group: "Financement" },
  { number: "164000", label: "Emprunt, capital", kind: "financement", group: "Financement" },
  { number: "165000", label: "Dépôts de garantie reçus", kind: "financement", group: "Financement" },
  { number: "211000", label: "Terrains", kind: "immobilisation", group: "Immobilisations" },
  { number: "213000", label: "Constructions", kind: "immobilisation", group: "Immobilisations" },
  { number: "213500", label: "Installations générales des constructions", kind: "immobilisation", group: "Immobilisations" },
  { number: "218300", label: "Matériel informatique", kind: "immobilisation", group: "Immobilisations" },
  { number: "218400", label: "Mobilier", kind: "immobilisation", group: "Immobilisations" },
  { number: "281300", label: "Amortissements des constructions", kind: "amortissement", group: "Amortissements" },
  { number: "281350", label: "Amortissements des installations générales", kind: "amortissement", group: "Amortissements" },
  { number: "281830", label: "Amortissements du matériel informatique", kind: "amortissement", group: "Amortissements" },
  { number: "281840", label: "Amortissements du mobilier", kind: "amortissement", group: "Amortissements" },
  { number: "512000", label: "Banque", kind: "tresorerie", group: "Trésorerie" },
  { number: "681100", label: "Dotations aux amortissements", kind: "dotation", group: "Amortissements" },
];

const BY_NUMBER = new Map(ACCOUNTS.map((account) => [account.number, account]));

export function account(number: string): Account | undefined {
  return BY_NUMBER.get(number);
}

export function accountLabel(number: string): string {
  return BY_NUMBER.get(number)?.label ?? number;
}

/** Comptes qu'une transaction bancaire peut mouvementer. */
export const TRANSACTION_ACCOUNTS = ACCOUNTS.filter((item) =>
  item.kind === "recette" || item.kind === "charge" || item.kind === "financement",
);

export function isTransactionAccount(number: string): boolean {
  return TRANSACTION_ACCOUNTS.some((item) => item.number === number);
}

/** TVA, cessions et plus-values : hors périmètre LMNP réel simplifié de l'outil. */
export const BANNED_PREFIXES = ["445", "675", "775"] as const;

export const BANK_ACCOUNT = "512000";
export const CAPITAL_ACCOUNT = "108000";
export const LOAN_ACCOUNT = "164000";
export const DEPOSIT_ACCOUNT = "165000";
export const DOTATION_ACCOUNT = "681100";
