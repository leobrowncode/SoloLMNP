/**
 * Feuille de recopie EFI : 2031, 2033-A, 2033-B, 2033-C, 2033-D et aide 2042-C-PRO.
 * Numéros de cases lus sur la liasse 2025 archivée (fiscal/2025/forms). Le millésime
 * des revenus 2026 n'est pas publié : la nomenclature 2025 est reprise et signalée.
 */
import { accountLabel } from "./accounts";
import type { ISODate } from "./dates";
import type { FiscalSplit, Stock } from "./fiscal";
import { assetDotation, priorDepreciation, type Entry } from "./ledger";
import type { Cents } from "./money";
import type { AssetInput } from "./types";

export type FormId = "2031" | "2033-A" | "2033-B" | "2033-C" | "2033-D" | "2042-C-PRO";

export interface CaseRow {
  key: string;
  form: FormId;
  box: string | null;
  label: string;
  value: Cents;
  accounts?: string[];
  total?: boolean;
}

export interface FormSection {
  title: string;
  rows: CaseRow[];
}

export interface FormSheet {
  id: FormId;
  title: string;
  sections: FormSection[];
  notes: string[];
}

export interface LiasseIssue {
  code: string;
  message: string;
}

export interface Liasse {
  cases: Record<string, Cents>;
  forms: FormSheet[];
  errors: LiasseIssue[];
  warnings: LiasseIssue[];
}

const FORM_REF: Record<FormId, string> = {
  "2031": "2031-SD",
  "2033-A": "2033-A-SD",
  "2033-B": "2033-B-SD",
  "2033-C": "2033-C-SD",
  "2033-D": "2033-D-SD",
  "2042-C-PRO": "2042-C-PRO",
};

function row(form: FormId, box: string | null, code: string, label: string, value: Cents, extra: Partial<CaseRow> = {}): CaseRow {
  return { key: `${FORM_REF[form]}/${box ?? code}`, form, box, label, value, ...extra };
}

function pick(amounts: Map<string, Cents>, prefixes: string[], skip: string[] = []): { total: Cents; accounts: string[] } {
  let total = 0;
  const accounts: string[] = [];
  for (const [accountNumber, amount] of amounts) {
    if (prefixes.some((prefix) => accountNumber.startsWith(prefix)) && !skip.some((prefix) => accountNumber.startsWith(prefix))) {
      total += amount;
      accounts.push(accountNumber);
    }
  }
  return { total, accounts: accounts.sort() };
}

const nonneg = (value: Cents) => Math.max(0, value);
const absneg = (value: Cents) => Math.max(0, -value);

export interface LiasseInput {
  year: number;
  start: ISODate;
  end: ISODate;
  firstExercise: boolean;
  nets: Map<string, Cents>;
  split: FiscalSplit;
  assets: readonly AssetInput[];
  depreciationStocksOpening: readonly Stock[];
  taxLossStocksOpening: readonly Stock[];
  entries: readonly Entry[];
}

function bilan(input: LiasseInput, errors: LiasseIssue[], warnings: LiasseIssue[]): FormSheet {
  let corpBrut = 0;
  let corpAmort = 0;
  let otherFixed = 0;
  let otherAmort = 0;
  let clients = 0;
  let bank = 0;
  let otherCurrent = 0;
  let capital = 0;
  let retained = 0;
  let resultEquity = 0;
  let otherEquity = 0;
  let loans = 0;
  let suppliers = 0;
  let taxDebts = 0;
  let provisions = 0;
  let otherDebts = 0;
  const accounts: Record<string, string[]> = {};
  const note = (code: string, accountNumber: string) => {
    (accounts[code] ??= []).push(accountNumber);
  };
  for (const [accountNumber, net] of [...input.nets].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const head = accountNumber[0];
    if (head === "6" || head === "7") continue;
    if (accountNumber.startsWith("16")) {
      loans += -net;
      note("loans", accountNumber);
    } else if (head === "1") {
      const amount = -net;
      if (accountNumber.startsWith("101") || accountNumber.startsWith("108")) {
        capital += amount;
        note("capital", accountNumber);
      } else if (accountNumber.startsWith("11")) retained += amount;
      else if (accountNumber.startsWith("120") || accountNumber.startsWith("129")) resultEquity += amount;
      else if (accountNumber.startsWith("15")) provisions += amount;
      else otherEquity += amount;
    } else if (head === "2" || head === "3" || head === "5") {
      if (accountNumber.startsWith("280") || accountNumber.startsWith("290")) otherAmort += -net;
      else if (accountNumber.startsWith("28") || accountNumber.startsWith("29")) {
        corpAmort += -net;
        note("corp", accountNumber);
      } else if (/^2[123]/.test(accountNumber)) {
        corpBrut += net;
        note("corp", accountNumber);
      } else if (/^2[067]/.test(accountNumber)) otherFixed += net;
      else if (/^5[1348]/.test(accountNumber)) {
        bank += net;
        note("bank", accountNumber);
      } else otherCurrent += net;
    } else if (accountNumber.startsWith("41")) clients += net;
    else if (/^40[138]/.test(accountNumber)) suppliers += -net;
    else if (/^4[234]/.test(accountNumber)) taxDebts += -net;
    else otherDebts += -net;
  }
  if (otherFixed || otherAmort || otherCurrent || otherEquity) {
    warnings.push({ code: "CLASSEMENT_INCOMPLET", message: "Des comptes de bilan ne sont pas détaillés sur les cases LMNP du 2033-A." });
  }
  const current = clients + bank + otherCurrent;
  const fixedBrut = corpBrut + otherFixed;
  const fixedNet = fixedBrut - corpAmort - otherAmort;
  const corpNet = corpBrut - corpAmort;
  if (corpNet < 0) errors.push({ code: "NET_NEGATIF", message: "La valeur nette des immobilisations est négative." });
  const assetsNet = fixedNet + current;
  const exerciseResult = input.split.accountingResult + resultEquity;
  const equityTotal = capital + retained + otherEquity + exerciseResult;
  const debtTotal = loans + suppliers + taxDebts + otherDebts;
  const liabilitiesTotal = equityTotal + provisions + debtTotal;
  if (assetsNet !== liabilitiesTotal) {
    errors.push({ code: "BILAN_2033A", message: "Le total actif net du 2033-A ne retrouve pas le total passif." });
  }
  const f = "2033-A" as const;
  return {
    id: f,
    title: "2033-A · Bilan simplifié",
    notes: [],
    sections: [
      {
        title: "Actif immobilisé",
        rows: [
          row(f, "028", "CORPORELLES_BRUT", "Immobilisations corporelles, brut", corpBrut, { accounts: accounts.corp }),
          row(f, "030", "CORPORELLES_NET", "Immobilisations corporelles, net", corpNet, { accounts: accounts.corp }),
          row(f, "044", "ACTIF_IMMOBILISE_BRUT", "Total I, brut", fixedBrut, { total: true }),
          row(f, "048", "ACTIF_IMMOBILISE_NET", "Total I, net", fixedNet, { total: true }),
        ],
      },
      {
        title: "Actif circulant",
        rows: [
          row(f, "068", "CLIENTS_BRUT", "Clients et comptes rattachés, brut", clients),
          row(f, "070", "CLIENTS_NET", "Clients et comptes rattachés, net", clients),
          row(f, "084", "DISPONIBILITES_BRUT", "Disponibilités, brut", bank, { accounts: accounts.bank }),
          row(f, "086", "DISPONIBILITES_NET", "Disponibilités, net", bank, { accounts: accounts.bank }),
          row(f, "096", "ACTIF_CIRCULANT_BRUT", "Total II, brut", current, { total: true }),
          row(f, "098", "ACTIF_CIRCULANT_NET", "Total II, net", current, { total: true }),
          row(f, "110", "ACTIF_TOTAL_BRUT", "Total général actif, brut", fixedBrut + current, { total: true }),
          row(f, "112", "ACTIF_TOTAL_NET", "Total général actif, net", assetsNet, { total: true }),
        ],
      },
      {
        title: "Passif",
        rows: [
          row(f, "120", "CAPITAL", "Capital individuel (compte de l'exploitant)", capital, { accounts: accounts.capital }),
          row(f, "134", "REPORT_A_NOUVEAU", "Report à nouveau", retained),
          row(f, "136", "RESULTAT_EXERCICE", "Résultat de l'exercice", exerciseResult),
          row(f, "142", "CAPITAUX_TOTAL", "Total I, capitaux propres", equityTotal, { total: true }),
          row(f, "154", "PROVISIONS", "Provisions pour risques et charges", provisions),
          row(f, "156", "EMPRUNTS", "Emprunts et dettes assimilées", loans, { accounts: accounts.loans }),
          row(f, "166", "FOURNISSEURS", "Fournisseurs et comptes rattachés", suppliers),
          row(f, "172", "DETTES_FISCALES", "Dettes fiscales et sociales", taxDebts),
          row(f, "175", "AUTRES_DETTES", "Autres dettes", otherDebts),
          row(f, "176", "DETTES_TOTAL", "Total III, dettes", debtTotal, { total: true }),
          row(f, "180", "PASSIF_TOTAL", "Total général passif", liabilitiesTotal, { total: true }),
        ],
      },
    ],
  };
}

function compteResultat(input: LiasseInput): FormSheet {
  const products = new Map<string, Cents>();
  const charges = new Map<string, Cents>();
  for (const [accountNumber, net] of input.nets) {
    if (accountNumber.startsWith("7")) products.set(accountNumber, -net);
    else if (accountNumber.startsWith("6")) charges.set(accountNumber, net);
  }
  const services = pick(products, ["70"]);
  const exploitationIncome = pick(products, ["7"], ["76", "77"]);
  const financialIncome = pick(products, ["76"]);
  const external = pick(charges, ["60", "61", "62"]);
  const taxes = pick(charges, ["63"]);
  const depreciation = pick(charges, ["681"]);
  const financialExpense = pick(charges, ["66", "67"]);
  const exploitationCharges = pick(charges, ["6"], ["66", "67"]);
  const split = input.split;
  const f = "2033-B" as const;
  return {
    id: f,
    title: "2033-B · Compte de résultat simplifié",
    notes: ["Cocher la case 018 « Formulaire déposé au titre de l'impôt sur le revenu »."],
    sections: [
      {
        title: "Résultat comptable",
        rows: [
          row(f, "217", "SERVICES_VENDUS", "Production vendue, services", services.total, { accounts: services.accounts }),
          row(f, "232", "PRODUITS", "Total des produits d'exploitation (I)", exploitationIncome.total, { accounts: exploitationIncome.accounts, total: true }),
          row(f, "242", "CHARGES_EXTERNES", "Autres charges externes", external.total, { accounts: external.accounts }),
          row(f, "244", "IMPOTS_TAXES", "Impôts, taxes et versements assimilés", taxes.total, { accounts: taxes.accounts }),
          row(f, "254", "DOTATIONS", "Dotations aux amortissements", depreciation.total, { accounts: depreciation.accounts }),
          row(f, "264", "CHARGES", "Total des charges d'exploitation (II)", exploitationCharges.total, { accounts: exploitationCharges.accounts, total: true }),
          row(f, "270", "RESULTAT_EXPLOITATION", "Résultat d'exploitation (I - II)", exploitationIncome.total - exploitationCharges.total, { total: true }),
          row(f, "280", "PRODUITS_FINANCIERS", "Produits financiers (III)", financialIncome.total, { accounts: financialIncome.accounts }),
          row(f, "294", "CHARGES_FINANCIERES", "Charges financières (V)", financialExpense.total, { accounts: financialExpense.accounts }),
          row(f, "312", "BENEFICE_COMPTABLE", "Bénéfice comptable", nonneg(split.accountingResult), { total: true }),
          row(f, "314", "DEFICIT_COMPTABLE", "Déficit comptable", absneg(split.accountingResult), { total: true }),
        ],
      },
      {
        title: "Résultat fiscal",
        rows: [
          row(f, "318", "AMORT_NON_DEDUCTIBLE", "Amortissements excédentaires (art. 39 C)", split.unusedDepreciation),
          row(f, "330", "REINTEGRATIONS_DIVERS", "Réintégrations diverses", split.additions),
          row(f, "350", "DEDUCTIONS_DIVERS", "Déductions diverses : amortissements antérieurs (art. 39 C)", split.priorDepreciationUsed),
          row(f, "352", "RESULTAT_FISCAL_AVANT_DEFICITS_BENEFICE", "Résultat fiscal avant déficits, bénéfice", nonneg(split.fiscalBeforeLosses)),
          row(f, "354", "RESULTAT_FISCAL_AVANT_DEFICITS_DEFICIT", "Résultat fiscal avant déficits, déficit", absneg(split.fiscalBeforeLosses)),
          row(f, "370", "RESULTAT_FISCAL", "Résultat fiscal, bénéfice", nonneg(split.fiscalBeforeLosses), { total: true }),
          row(f, "372", "RESULTAT_FISCAL_DEFICIT", "Résultat fiscal, déficit", absneg(split.fiscalBeforeLosses), { total: true }),
        ],
      },
    ],
  };
}

type GrossKey = "terrains" | "constructions" | "agencements" | "autres";
const GROSS_BOXES: Record<GrossKey, [string, string, string, string]> = {
  terrains: ["420", "422", "426", "Terrains"],
  constructions: ["430", "432", "436", "Constructions"],
  agencements: ["450", "452", "456", "Installations générales, agencements"],
  autres: ["470", "472", "476", "Autres immobilisations corporelles"],
};
const AMORT_BOXES: Record<Exclude<GrossKey, "terrains">, [string, string, string, string]> = {
  constructions: ["520", "522", "526", "Constructions"],
  agencements: ["540", "542", "546", "Installations générales, agencements"],
  autres: ["560", "562", "566", "Autres immobilisations corporelles"],
};

export function grossKey(accountNumber: string): GrossKey {
  if (accountNumber.startsWith("211")) return "terrains";
  if (accountNumber.startsWith("2135") || accountNumber.startsWith("2181")) return "agencements";
  if (accountNumber.startsWith("212") || accountNumber.startsWith("213")) return "constructions";
  return "autres";
}

function amortKey(accountNumber: string): GrossKey {
  if (accountNumber.startsWith("2811")) return "terrains";
  if (accountNumber.startsWith("28135") || accountNumber.startsWith("28181")) return "agencements";
  if (accountNumber.startsWith("2812") || accountNumber.startsWith("2813")) return "constructions";
  return "autres";
}

function immobilisations(input: LiasseInput, errors: LiasseIssue[]): FormSheet {
  const gross: Record<GrossKey, [Cents, Cents]> = { terrains: [0, 0], constructions: [0, 0], agencements: [0, 0], autres: [0, 0] };
  const amort: Record<GrossKey, [Cents, Cents]> = { terrains: [0, 0], constructions: [0, 0], agencements: [0, 0], autres: [0, 0] };
  for (const asset of input.assets) {
    if (asset.serviceDate > input.end || asset.gross <= 0) continue;
    const slot = asset.serviceDate < input.start && !input.firstExercise ? 0 : 1;
    gross[grossKey(asset.account)][slot] += asset.gross;
    if (asset.depreciationAccount) {
      const key = amortKey(asset.depreciationAccount);
      amort[key][0] += priorDepreciation(asset, input.start);
      amort[key][1] += assetDotation(asset, input.start, input.end);
    }
  }
  const f = "2033-C" as const;
  const grossRows: CaseRow[] = [];
  const totals = [0, 0, 0];
  for (const key of Object.keys(GROSS_BOXES) as GrossKey[]) {
    const [start, increase, end, label] = GROSS_BOXES[key];
    const [opening, added] = gross[key];
    totals[0]! += opening;
    totals[1]! += added;
    totals[2]! += opening + added;
    grossRows.push(
      row(f, start, `${key}_brut_debut`, `${label}, valeur brute au début`, opening),
      row(f, increase, `${key}_brut_augmentation`, `${label}, augmentations`, added),
      row(f, end, `${key}_brut_fin`, `${label}, valeur brute à la fin`, opening + added),
    );
  }
  grossRows.push(
    row(f, "490", "IMMO_BRUT_DEBUT", "Total, valeur brute au début", totals[0]!, { total: true }),
    row(f, "492", "IMMO_BRUT_AUGMENTATION", "Total, augmentations", totals[1]!, { total: true }),
    row(f, "496", "IMMO_BRUT_FIN", "Total, valeur brute à la fin", totals[2]!, { total: true }),
  );
  const amortRows: CaseRow[] = [];
  const amortTotals = [0, 0, 0];
  for (const key of Object.keys(AMORT_BOXES) as Exclude<GrossKey, "terrains">[]) {
    const [start, current, end, label] = AMORT_BOXES[key];
    const [opening, dotation] = amort[key];
    amortTotals[0]! += opening;
    amortTotals[1]! += dotation;
    amortTotals[2]! += opening + dotation;
    amortRows.push(
      row(f, start, `${key}_amort_debut`, `${label}, amortissements au début`, opening),
      row(f, current, `${key}_amort_dotation`, `${label}, dotations de l'exercice`, dotation),
      row(f, end, `${key}_amort_fin`, `${label}, amortissements à la fin`, opening + dotation),
    );
  }
  amortRows.push(
    row(f, "570", "IMMO_AMORT_DEBUT", "Total, amortissements au début", amortTotals[0]!, { total: true }),
    row(f, "572", "IMMO_AMORT_DOTATION", "Total, dotations de l'exercice", amortTotals[1]!, { total: true }),
    row(f, "576", "IMMO_AMORT_FIN", "Total, amortissements à la fin", amortTotals[2]!, { total: true }),
  );
  let ledgerGross = 0;
  let ledgerAmort = 0;
  let ledgerDotation = 0;
  for (const [accountNumber, net] of input.nets) {
    if (/^2[0-7]/.test(accountNumber)) ledgerGross += net;
    else if (/^2[89]/.test(accountNumber)) ledgerAmort += -net;
    else if (accountNumber.startsWith("681")) ledgerDotation += net;
  }
  if (ledgerGross !== totals[2] || ledgerAmort !== amortTotals[2] || ledgerDotation !== amortTotals[1]) {
    errors.push({ code: "ECART_IMMOBILISATIONS", message: "Le registre des immobilisations ne retrouve pas les comptes 2, 28 et 681." });
  }
  return {
    id: f,
    title: "2033-C · Immobilisations et amortissements",
    notes: ["Cadres plus-values et moins-values : néant (aucune cession)."],
    sections: [
      { title: "Immobilisations", rows: grossRows },
      { title: "Amortissements", rows: amortRows },
    ],
  };
}

function provisionsDeficits(input: LiasseInput): FormSheet {
  return {
    id: "2033-D",
    title: "2033-D · Provisions, amortissements dérogatoires, déficits",
    notes: [
      "Cadre I, relevé des provisions : néant.",
      "Cadre II, déficits reportables : non servi à l'impôt sur le revenu. Les déficits LMNP se reportent sur la 2042-C-PRO.",
    ],
    sections: [
      {
        title: "Suivi des déficits LMNP (annexe, non recopiée)",
        rows: input.taxLossStocksOpening.map((stock) =>
          row("2033-D", null, `DEFICIT_${stock.originYear}`, `Déficit ${stock.originYear} restant à l'ouverture`, stock.remaining),
        ),
      },
      {
        title: "Suivi des amortissements non déduits, art. 39 C (annexe, non recopiée)",
        rows: input.depreciationStocksOpening.map((stock) =>
          row("2033-D", null, `AMORT39C_${stock.originYear}`, `Amortissements ${stock.originYear} restant à l'ouverture`, stock.remaining),
        ),
      },
    ],
  };
}

function resultat2031(input: LiasseInput): FormSheet {
  const before = input.split.fiscalBeforeLosses;
  const benefit = nonneg(before);
  const deficit = absneg(before);
  const f = "2031" as const;
  return {
    id: f,
    title: "2031 · Déclaration de résultats BIC",
    notes: [
      "Régime : réel simplifié d'imposition. Comptabilité informatisée : oui, logiciel SoloLMNP.",
      "2031-bis : cadre I, autres locations meublées non professionnelles.",
    ],
    sections: [
      {
        title: "Cadre C, récapitulation",
        rows: [
          row(f, null, "2031_RESULTAT_BENEFICE", "Ligne 1, résultat fiscal, bénéfice (case 370)", benefit),
          row(f, null, "2031_RESULTAT_DEFICIT", "Ligne 1, résultat fiscal, déficit (case 372)", deficit),
          row(f, null, "2031_IMPOSABLE_BENEFICE", "Ligne 4, bénéfice imposable", benefit),
          row(f, null, "2031_IMPOSABLE_DEFICIT", "Ligne 4, déficit déductible", deficit),
          row(f, null, "2031_BIC_NON_PRO_BENEFICE", "Ligne 7, dont BIC non professionnels, bénéfice", benefit),
          row(f, null, "2031_BIC_NON_PRO_DEFICIT", "Ligne 7, dont BIC non professionnels, déficit", deficit),
        ],
      },
      {
        title: "2031-bis, cadre I",
        rows: [
          { ...row(f, null, "2031BIS_LMNP_BENEFICE", "Locations meublées non professionnelles, bénéfice", benefit), key: "2031-BIS-SD/2031BIS_LMNP_BENEFICE" },
          { ...row(f, null, "2031BIS_LMNP_DEFICIT", "Locations meublées non professionnelles, déficit", deficit), key: "2031-BIS-SD/2031BIS_LMNP_DEFICIT" },
        ],
      },
    ],
  };
}

const PRIOR_BOXES = ["5GA", "5GB", "5GC", "5GD", "5GE", "5GF", "5GG", "5GH", "5GI", "5GJ"] as const;

/** Case 5GA à 5GJ pour un déficit né en `originYear`, sur la déclaration des revenus `incomeYear`. */
export function priorDeficitBox(originYear: number, incomeYear: number): string | null {
  const index = originYear - (incomeYear - 10);
  return index >= 0 && index < PRIOR_BOXES.length ? PRIOR_BOXES[index]! : null;
}

function declaration2042(input: LiasseInput): FormSheet {
  const before = input.split.fiscalBeforeLosses;
  const f = "2042-C-PRO" as const;
  const prior: CaseRow[] = [];
  for (const stock of [...input.taxLossStocksOpening].sort((a, b) => a.originYear - b.originYear)) {
    const box = priorDeficitBox(stock.originYear, input.year);
    if (box && stock.remaining > 0) {
      prior.push(row(f, box, `DEFICIT_${stock.originYear}`, `Déficits ${stock.originYear} non encore imputés`, stock.remaining));
    }
  }
  return {
    id: f,
    title: "2042-C-PRO · Aide au report",
    notes: ["Locations meublées non professionnelles, régime réel, cas général. Déclarant 1."],
    sections: [
      {
        title: "Revenus des locations meublées non professionnelles",
        rows: [
          row(f, "5NA", "LMNP_BENEFICE", "Revenus imposables", nonneg(before)),
          row(f, "5NY", "LMNP_DEFICIT", "Déficits de l'année", absneg(before)),
        ],
      },
      { title: "Déficits des années antérieures non encore déduits", rows: prior },
    ],
  };
}

export function buildLiasse(input: LiasseInput): Liasse {
  const errors: LiasseIssue[] = [];
  const warnings: LiasseIssue[] = [];
  const forms = [
    resultat2031(input),
    bilan(input, errors, warnings),
    compteResultat(input),
    immobilisations(input, errors),
    provisionsDeficits(input),
    declaration2042(input),
  ];
  const cases: Record<string, Cents> = {};
  for (const form of forms) {
    if (form.id === "2033-D") continue;
    for (const section of form.sections) for (const item of section.rows) cases[item.key] = item.value;
  }
  return { cases, forms, errors, warnings };
}

export function describeAccounts(accounts: string[] | undefined): string {
  return (accounts ?? []).map((accountNumber) => `${accountNumber} ${accountLabel(accountNumber)}`).join(", ");
}
