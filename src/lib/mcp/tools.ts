/** Outils du connecteur MCP : lecture du dossier, calculs du moteur et saisies, en euros. */
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { assets, transactions, type Asset } from "@/lib/db/schema";
import { assetSlug, splitTransactionIn, uniqueKey } from "@/lib/dossier";
import { accountLabel, CAPITAL_ACCOUNT, isTransactionAccount, TRANSACTION_ACCOUNTS } from "@/lib/engine/accounts";
import { computeYear, type YearResult } from "@/lib/engine/build";
import {
  CATEGORY_DEFAULTS,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  DEFAULT_FURNITURE_MONTHS,
  DEFAULT_GRID,
  DEFAULT_LAND_RATIO,
  ventilate,
  type AssetCategory,
  type AssetDraft,
  type GridComponent,
} from "@/lib/engine/components";
import { isISODate } from "@/lib/engine/dates";
import { schedule } from "@/lib/engine/depreciation";
import type { Stock } from "@/lib/engine/fiscal";
import { assetDotation, priorDepreciation } from "@/lib/engine/ledger";
import { roundToEuro, type Cents } from "@/lib/engine/money";
import { IGNORED_ACCOUNT, type YearInput } from "@/lib/engine/types";
import { loadWorkspace, STATUS_LABELS, toYearInput, type Workspace } from "@/lib/workspace";
import { GUIDE_TOPICS, guideText } from "./guide";

export class ToolError extends Error {}

export interface Tool {
  name: string;
  title: string;
  description: string;
  input: z.ZodRawShape;
  write: boolean;
  destructive?: boolean;
  run(db: Database, args: Record<string, unknown>): Promise<unknown>;
}

function tool<Shape extends z.ZodRawShape>(definition: {
  name: string;
  title: string;
  description: string;
  input: Shape;
  write?: boolean;
  destructive?: boolean;
  run(db: Database, args: z.infer<z.ZodObject<Shape>>): Promise<unknown>;
}): Tool {
  return { ...definition, write: definition.write ?? false, run: (db, args) => definition.run(db, z.object(definition.input).parse(args)) };
}

const eur = (cents: Cents | undefined) => (cents ?? 0) / 100;

function cents(value: number, label: string): Cents {
  const scaled = value * 100;
  const rounded = Math.round(scaled);
  if (!Number.isFinite(value) || Math.abs(scaled - rounded) > 1e-6 || !Number.isSafeInteger(rounded)) {
    throw new ToolError(`${label} : montant en euros avec deux décimales au plus.`);
  }
  return rounded;
}

function checkDate(value: string, label: string): string {
  if (!isISODate(value)) throw new ToolError(`${label} : date AAAA-MM-JJ attendue.`);
  return value;
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

async function openYear(db: Database, annee?: number): Promise<Workspace> {
  const workspace = await loadWorkspace(db);
  if (!workspace) throw new ToolError("Aucun dossier : créer le bien dans SoloLMNP (écran Bienvenue).");
  if (annee === undefined || workspace.year.year === annee) return workspace;
  const target = workspace.years.find((item) => item.year === annee);
  if (!target) throw new ToolError(`Exercice ${annee} introuvable. Exercices : ${workspace.years.map((item) => item.year).join(", ")}.`);
  return (await loadWorkspace(db, target.id))!;
}

function writable(workspace: Workspace): void {
  if (workspace.year.status === "declare") throw new ToolError(`L'exercice ${workspace.year.year} est Déclaré : repasser en Brouillon dans SoloLMNP pour le modifier.`);
}

/** Fin du dernier exercice Déclaré : une immobilisation en service avant cette date a déjà servi à une déclaration. */
function declaredUntil(workspace: Workspace): string | null {
  return workspace.years.filter((item) => item.status === "declare").reduce<string | null>((last, item) => (last === null || item.endDate > last ? item.endDate : last), null);
}

function guardAsset(workspace: Workspace, serviceDate: string): void {
  const until = declaredUntil(workspace);
  if (until && serviceDate <= until) throw new ToolError(`Immobilisation en service pendant un exercice Déclaré (jusqu'au ${until}) : modification refusée.`);
}

function compute(input: YearInput): YearResult {
  try {
    return computeYear(input);
  } catch (error) {
    throw new ToolError(`Calcul impossible : ${error instanceof Error ? error.message : String(error)}`);
  }
}

const stocks = (items: readonly Stock[]) => items.filter((item) => item.remaining > 0).map((item) => ({ origine: item.originYear, montant: eur(item.remaining) }));

const annee = z.number().int().min(2000).max(2100).optional().describe("Exercice (année). Par défaut le plus récent.");
const accountHelp = "Compte PCG de l'outil plan_comptable, ou IGNORE (hors activité).";

function checkAccount(value: string | null | undefined, label: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (value === IGNORED_ACCOUNT || isTransactionAccount(value)) return value;
  throw new ToolError(`${label} : compte ${value} non proposé (voir plan_comptable).`);
}

function planRows(draft: Pick<AssetDraft, "gross" | "durationMonths" | "serviceDate" | "depreciationAccount">) {
  if (!draft.depreciationAccount) return [];
  return schedule({ base: draft.gross, durationMonths: draft.durationMonths, serviceDate: draft.serviceDate }).map((row) => ({
    annee: row.year,
    dotation: eur(row.dotation),
    cumul: eur(row.closing),
    valeur_nette: eur(row.net),
  }));
}

function draftFigures(draft: AssetDraft) {
  const first = draft.depreciationAccount ? (schedule({ base: draft.gross, durationMonths: draft.durationMonths, serviceDate: draft.serviceDate })[0]?.dotation ?? 0) : 0;
  const full = draft.depreciationAccount && draft.durationMonths ? Math.round((draft.gross * 12) / draft.durationMonths) : 0;
  return { first, full };
}

function draftView(draft: AssetDraft) {
  const { first, full } = draftFigures(draft);
  return {
    libelle: draft.label,
    categorie: draft.category,
    compte: draft.account,
    valeur_brute: eur(draft.gross),
    duree_mois: draft.durationMonths,
    mise_en_service: draft.serviceDate,
    dotation_premiere_annee: eur(first),
    dotation_annee_pleine: eur(full),
  };
}

async function insertDrafts(db: Database, workspace: Workspace, drafts: AssetDraft[]): Promise<number[]> {
  const taken = new Set(workspace.assets.map((item) => item.key));
  const rows = await db
    .insert(assets)
    .values(drafts.map((draft, index) => ({ ...draft, key: uniqueKey(draft.key, taken), propertyId: workspace.property.id, position: workspace.assets.length + index })))
    .returning({ id: assets.id });
  return rows.map((row) => row.id);
}

const PAYMENT_REMINDER =
  "La ligne bancaire qui a payé cette immobilisation ne doit pas être une charge : la passer en IGNORE. Payée depuis le compte personnel : saisir un apport 108000 du même montant à la date d'achat.";

const dossier = tool({
  name: "dossier",
  title: "Dossier",
  description: "Bien, exercices et leur statut, dates et soldes d'ouverture de l'exercice, reports 39 C et déficits, nombre de lignes à catégoriser. À lire en premier.",
  input: { annee },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    const { property, year } = workspace;
    return {
      bien: { nom: property.name, adresse: property.address, ville: property.city, siret: property.siret, regime: "Réel simplifié", debut_activite: property.activityStart },
      exercices: workspace.years.map((item) => ({ annee: item.year, du: item.startDate, au: item.endDate, statut: STATUS_LABELS[item.status] ?? item.status })),
      exercice: {
        annee: year.year,
        du: year.startDate,
        au: year.endDate,
        statut: STATUS_LABELS[year.status] ?? year.status,
        ouverture: { banque: eur(year.openingBank), emprunt_capital_restant: eur(year.openingLoan), depots_de_garantie: eur(year.openingDeposits) },
        reports: {
          amortissements_39c: workspace.carries.filter((item) => item.kind === "amortissement").map((item) => ({ origine: item.originYear, montant: eur(item.amount) })),
          deficits: workspace.carries.filter((item) => item.kind === "deficit").map((item) => ({ origine: item.originYear, montant: eur(item.amount) })),
        },
      },
      compteurs: {
        transactions: workspace.transactions.length,
        a_categoriser: workspace.transactions.filter((item) => !item.account).length,
        immobilisations: workspace.assets.length,
      },
    };
  },
});

const synthese = tool({
  name: "synthese",
  title: "Synthèse et résultat",
  description:
    "Résultat de l'exercice calculé par le moteur : recettes, charges par poste et par compte, dotation aux amortissements, plafond 39 C, résultat comptable et fiscal, stocks reportés, trésorerie, contrôles. Avec `au`, situation intermédiaire arrêtée à cette date (amortissement proratisé, lignes postérieures écartées).",
  input: { annee, au: z.string().optional().describe("Date d'arrêté AAAA-MM-JJ dans l'exercice, par exemple 2026-06-30 pour un premier semestre.") },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    let input = toYearInput(workspace);
    const stop = args.au ? checkDate(args.au, "au") : input.end;
    if (stop < input.start || stop > input.end) throw new ToolError(`au doit être entre ${input.start} et ${input.end}.`);
    if (stop !== input.end) {
      input = { ...input, end: stop, assets: input.assets.filter((item) => item.serviceDate <= stop), transactions: input.transactions.filter((item) => item.date <= stop) };
    }
    const result = compute(input);
    const { split } = result;
    return {
      periode: { du: input.start, au: input.end, exercice_complet: stop === workspace.year.endDate },
      ...(stop !== workspace.year.endDate
        ? { avertissement: "Situation intermédiaire : le plafond 39 C et l'imputation des déficits ne sont définitifs que sur l'exercice complet." }
        : {}),
      recettes_locatives: eur(result.revenue),
      produits_total: eur(result.income),
      charges: {
        total_hors_amortissements: eur(result.otherCharges),
        par_poste: result.chargeGroups.map((group) => ({
          poste: group.group,
          montant: eur(group.amount),
          comptes: group.accounts.map((number) => ({ compte: number, libelle: accountLabel(number), montant: eur(result.chargesByAccount.get(number)) })),
        })),
      },
      amortissements: {
        dotation_comptable: eur(result.depreciation),
        plafond_39c: eur(split.capacity),
        deduit_sur_l_exercice: eur(split.currentDeductible),
        non_deduit_mis_en_stock: eur(split.unusedDepreciation),
        stock_anterieur_impute: eur(split.priorDepreciationUsed),
      },
      resultat_comptable: eur(split.accountingResult),
      deficits_anterieurs_imputes: eur(split.priorTaxLossUsed),
      resultat_fiscal: eur(split.fiscalResult),
      deficit_cree: eur(split.taxLoss),
      stocks_fin: { amortissements_39c: stocks(result.depreciationStocksClosing), deficits: stocks(result.taxLossStocksClosing) },
      tresorerie_fin: {
        banque: eur(result.closing.bank),
        emprunt_capital_restant: eur(result.closing.loan),
        depots_de_garantie: eur(result.closing.deposits),
        compte_exploitant: eur(result.closing.capital),
      },
      controles: result.controls.filter((item) => item.severity !== "ok").map((item) => ({ gravite: item.severity === "error" ? "erreur" : "alerte", titre: item.title, detail: item.detail ?? null })),
      compteurs: { transactions: result.counts.transactions, a_categoriser: result.counts.uncategorized, ignorees: result.counts.ignored },
    };
  },
});

const listTransactions = tool({
  name: "transactions",
  title: "Transactions",
  description: "Lignes bancaires de l'exercice avec leur compte, filtrables par période, compte, texte ou lignes à catégoriser. Montants en euros : positif = encaissement, négatif = dépense.",
  input: {
    annee,
    du: z.string().optional().describe("Date de début AAAA-MM-JJ."),
    au: z.string().optional().describe("Date de fin AAAA-MM-JJ."),
    compte: z.string().optional().describe("Numéro de compte ou IGNORE."),
    a_categoriser: z.boolean().optional().describe("true : seulement les lignes sans compte."),
    recherche: z.string().optional().describe("Texte cherché dans le libellé, la note ou la pièce (sans accents ni casse)."),
    limite: z.number().int().min(1).max(1000).default(200),
  },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    const needle = args.recherche ? normalize(args.recherche) : null;
    const rows = workspace.transactions.filter(
      (item) =>
        (!args.du || item.date >= args.du) &&
        (!args.au || item.date <= args.au) &&
        (!args.compte || item.account === args.compte) &&
        (!args.a_categoriser || !item.account) &&
        (!needle || normalize(`${item.label} ${item.note} ${item.piece}`).includes(needle)),
    );
    return {
      exercice: workspace.year.year,
      total: rows.length,
      encaissements: eur(rows.filter((item) => item.amount > 0).reduce((acc, item) => acc + item.amount, 0)),
      decaissements: eur(rows.filter((item) => item.amount < 0).reduce((acc, item) => acc + item.amount, 0)),
      lignes: rows.slice(0, args.limite).map((item) => ({
        id: item.id,
        date: item.date,
        libelle: item.label,
        montant: eur(item.amount),
        compte: item.account,
        compte_libelle: item.account ? (item.account === IGNORED_ACCOUNT ? "Hors activité" : accountLabel(item.account)) : "À catégoriser",
        note: item.note || null,
        piece: item.piece || null,
        origine: item.source,
        ventilation: item.groupId,
      })),
    };
  },
});

function assetView(row: Asset, input: YearInput, plan: boolean) {
  const asset = input.assets.find((item) => item.key === row.key);
  const prior = asset ? priorDepreciation(asset, input.start) : 0;
  const current = asset ? assetDotation(asset, input.start, input.end) : 0;
  return {
    id: row.id,
    libelle: row.label,
    groupe: row.groupLabel || null,
    categorie: row.category,
    categorie_libelle: CATEGORY_LABELS[row.category as AssetCategory] ?? row.category,
    compte: row.account,
    valeur_brute: eur(row.gross),
    duree_mois: row.durationMonths,
    mise_en_service: row.serviceDate,
    amortissements_anterieurs: eur(prior),
    dotation_exercice: eur(current),
    amortissements_cumules: eur(prior + current),
    valeur_nette: eur(row.gross - prior - current),
    ...(plan ? { plan: planRows(row) } : {}),
  };
}

const listAssets = tool({
  name: "immobilisations",
  title: "Immobilisations et amortissements",
  description: "Registre des immobilisations (composants du bien, mobilier, travaux) avec amortissements antérieurs, dotation de l'exercice, valeur nette et, sur demande, plan d'amortissement annuel.",
  input: { annee, plan: z.boolean().default(false).describe("true : joindre le plan d'amortissement année par année.") },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    const input = toYearInput(workspace);
    return {
      exercice: workspace.year.year,
      total: {
        valeur_brute: eur(workspace.assets.reduce((acc, item) => acc + item.gross, 0)),
        dotation_exercice: eur(input.assets.reduce((acc, item) => acc + assetDotation(item, input.start, input.end), 0)),
      },
      immobilisations: workspace.assets.map((row) => assetView(row, input, args.plan)),
    };
  },
});

const liasse = tool({
  name: "liasse",
  title: "Liasse fiscale",
  description: "Cases de la 2031, des 2033-A à D et aide 2042-C-PRO de l'exercice, avec montants arrondis à l'euro. Numérotation des cases de la liasse 2025 tant que le millésime 2026 n'est pas publié.",
  input: { annee },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    const result = compute(toYearInput(workspace));
    return {
      exercice: workspace.year.year,
      formulaires: result.liasse.forms.map((form) => ({
        formulaire: form.id,
        titre: form.title,
        rubriques: form.sections.map((section) => ({
          titre: section.title,
          cases: section.rows.map((row) => ({ case: row.box, libelle: row.label, montant: roundToEuro(row.value), montant_exact: eur(row.value) })),
        })),
      })),
      erreurs: result.liasse.errors.map((item) => item.message),
      alertes: result.liasse.warnings.map((item) => item.message),
    };
  },
});

const chart = tool({
  name: "plan_comptable",
  title: "Plan comptable et catégories",
  description: "Comptes utilisables sur une transaction, catégories d'immobilisation avec compte et durée par défaut, grille de ventilation par défaut du bien.",
  input: {},
  async run() {
    return {
      comptes_transactions: [
        ...TRANSACTION_ACCOUNTS.map((item) => ({ compte: item.number, libelle: item.label, nature: item.kind, poste: item.group })),
        { compte: IGNORED_ACCOUNT, libelle: "Hors activité (exclue du calcul)", nature: "ignore", poste: "Hors activité" },
      ],
      categories_immobilisations: CATEGORY_ORDER.map((key) => ({
        categorie: key,
        libelle: CATEGORY_LABELS[key],
        compte: CATEGORY_DEFAULTS[key].account,
        duree_mois_defaut: CATEGORY_DEFAULTS[key].durationMonths,
      })),
      grille_ventilation_defaut: {
        terrain_pourcentage_du_prix: DEFAULT_LAND_RATIO / 100,
        composants_du_bati: DEFAULT_GRID.map((item) => ({ libelle: item.label, categorie: item.category, quote_part_pourcentage: item.ratio / 100, duree_mois: item.durationMonths })),
        mobilier_duree_mois: DEFAULT_FURNITURE_MONTHS,
      },
    };
  },
});

const guide = tool({
  name: "guide_lmnp",
  title: "Guide LMNP",
  description:
    "Règles appliquées par SoloLMNP et comment saisir les cas courants : deux comptes bancaires, achat et financement, frais de notaire et d'agence, emprunt et courtage, mobilier, travaux, charges courantes, amortissement et 39 C, situation à mi-exercice.",
  input: { sujet: z.enum(GUIDE_TOPICS).optional().describe("Sujet ; sans sujet, le guide complet.") },
  async run(_db, args) {
    return guideText(args.sujet);
  },
});

const addTransactions = tool({
  name: "ajouter_transactions",
  title: "Ajouter des transactions",
  description:
    "Enregistre des lignes dans l'exercice. Montant en euros vu du compte bancaire du LMNP : négatif = dépense, positif = encaissement. paye_par = compte_personnel pour une opération passée par un compte personnel : une ligne 108000 (apport ou prélèvement de l'exploitant) la compense. Les lignes déjà saisies à l'identique sont écartées.",
  write: true,
  input: {
    annee,
    lignes: z
      .array(
        z.object({
          date: z.string().describe("AAAA-MM-JJ, dans l'exercice."),
          libelle: z.string().trim().min(1).max(200),
          montant: z.number().describe("Euros, négatif = dépense."),
          compte: z.string().optional().describe(`${accountHelp} Absent : à catégoriser.`),
          note: z.string().trim().max(500).optional(),
          piece: z.string().trim().max(40).optional().describe("Référence de la pièce justificative."),
          paye_par: z.enum(["banque", "compte_personnel"]).default("banque"),
        }),
      )
      .min(1)
      .max(500),
    ignorer_doublons: z.boolean().default(true),
  },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    writable(workspace);
    const { startDate, endDate } = workspace.year;
    const seen = new Set(workspace.transactions.map((item) => `${item.date}|${item.amount}|${normalize(item.label)}`));
    const errors: string[] = [];
    const duplicates: string[] = [];
    const rows: (typeof transactions.$inferInsert)[] = [];
    let offsets = 0;
    args.lignes.forEach((line, index) => {
      const label = `Ligne ${index + 1}`;
      try {
        const date = checkDate(line.date, label);
        if (date < startDate || date > endDate) throw new ToolError(`${label} : ${date} hors exercice (${startDate} au ${endDate}).`);
        const amount = cents(line.montant, label);
        if (amount === 0) throw new ToolError(`${label} : montant nul.`);
        const account = checkAccount(line.compte, label);
        const personal = line.paye_par === "compte_personnel";
        if (personal && (!account || account === IGNORED_ACCOUNT || account === CAPITAL_ACCOUNT)) {
          throw new ToolError(`${label} : une opération du compte personnel exige un compte de recette, de charge ou de financement.`);
        }
        const key = `${date}|${amount}|${normalize(line.libelle)}`;
        if (args.ignorer_doublons && seen.has(key)) {
          duplicates.push(`${date} ${line.libelle} ${eur(amount)}`);
          return;
        }
        const base = { fiscalYearId: workspace.year.id, date, note: line.note ?? "", piece: line.piece ?? "", source: "manuel" as const };
        rows.push({ ...base, label: line.libelle, amount, account });
        if (personal) {
          offsets += 1;
          const prefix = amount < 0 ? "Apport personnel" : "Prélèvement personnel";
          rows.push({ ...base, label: `${prefix} : ${line.libelle}`.slice(0, 200), amount: -amount, account: CAPITAL_ACCOUNT, note: base.note || "Contrepartie compte personnel" });
        }
      } catch (error) {
        if (error instanceof ToolError) errors.push(error.message);
        else throw error;
      }
    });
    if (errors.length) throw new ToolError(`Rien n'a été enregistré.\n${errors.join("\n")}`);
    const inserted = rows.length ? await db.insert(transactions).values(rows).returning({ id: transactions.id }) : [];
    return {
      enregistrees: rows.length - offsets,
      lignes_108000_ajoutees: offsets,
      ids: inserted.map((row) => row.id),
      doublons_ecartes: duplicates,
    };
  },
});

const categorize = tool({
  name: "categoriser_transactions",
  title: "Catégoriser des transactions",
  description: "Change le compte, la note ou le libellé de transactions existantes (id lus avec l'outil transactions). compte null : remettre à catégoriser.",
  write: true,
  input: {
    annee,
    lignes: z
      .array(
        z.object({
          id: z.number().int(),
          compte: z.string().nullable().optional().describe(accountHelp),
          note: z.string().trim().max(500).optional(),
          libelle: z.string().trim().min(1).max(200).optional(),
        }),
      )
      .min(1)
      .max(500),
  },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    writable(workspace);
    const missing: number[] = [];
    let updated = 0;
    for (const line of args.lignes) {
      const changes: Partial<typeof transactions.$inferInsert> = {};
      if (line.compte !== undefined) changes.account = checkAccount(line.compte, `Transaction ${line.id}`);
      if (line.note !== undefined) changes.note = line.note;
      if (line.libelle !== undefined) changes.label = line.libelle;
      if (Object.keys(changes).length === 0) continue;
      const rows = await db
        .update(transactions)
        .set(changes)
        .where(and(eq(transactions.id, line.id), eq(transactions.fiscalYearId, workspace.year.id)))
        .returning({ id: transactions.id });
      if (rows.length) updated += 1;
      else missing.push(line.id);
    }
    return { modifiees: updated, introuvables: missing };
  },
});

const split = tool({
  name: "ventiler_transaction",
  title: "Ventiler une transaction",
  description:
    "Répartit une ligne bancaire sur plusieurs comptes, par exemple une échéance de prêt en capital 164000, intérêts 661000 et assurance 616000, ou une facture mixte. Les montants (même signe que la ligne d'origine) doivent totaliser le montant d'origine. Sur une ligne déjà ventilée, remplace la ventilation.",
  write: true,
  input: {
    annee,
    id: z.number().int(),
    lignes: z
      .array(z.object({ libelle: z.string().trim().min(1).max(200), compte: z.string().describe(accountHelp), montant: z.number().describe("Euros, même signe que la ligne d'origine.") }))
      .min(2)
      .max(12),
  },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    writable(workspace);
    const parts = args.lignes.map((line, index) => ({
      label: line.libelle,
      account: checkAccount(line.compte, `Ligne ${index + 1}`),
      amount: cents(line.montant, `Ligne ${index + 1}`),
    }));
    const result = await splitTransactionIn(db, workspace, { id: args.id, parts });
    if (!result.ok) throw new ToolError(result.error);
    return result.message ?? "Ligne ventilée";
  },
});

const removeTransactions = tool({
  name: "supprimer_transactions",
  title: "Supprimer des transactions",
  description: "Supprime définitivement des transactions de l'exercice par id. Pour une ligne ventilée, supprimer toutes ses lignes.",
  write: true,
  destructive: true,
  input: { annee, ids: z.array(z.number().int()).min(1).max(500) },
  async run(db, args) {
    const workspace = await openYear(db, args.annee);
    writable(workspace);
    const rows = await db
      .delete(transactions)
      .where(and(inArray(transactions.id, args.ids), eq(transactions.fiscalYearId, workspace.year.id)))
      .returning({ id: transactions.id });
    return { supprimees: rows.length, introuvables: args.ids.filter((id) => !rows.some((row) => row.id === id)) };
  },
});

const category = z.enum(CATEGORY_ORDER as [AssetCategory, ...AssetCategory[]]);

const addAsset = tool({
  name: "ajouter_immobilisation",
  title: "Ajouter une immobilisation",
  description:
    "Immobilise un meuble, un équipement ou des travaux d'amélioration et calcule son plan d'amortissement. Simulation tant que enregistrer n'est pas true. SoloLMNP génère l'écriture d'acquisition qui débite la banque : la ligne bancaire du paiement passe en IGNORE.",
  write: true,
  input: {
    libelle: z.string().trim().min(1).max(120),
    categorie: category,
    montant: z.number().positive().describe("Valeur brute en euros (prix payé, frais d'installation compris)."),
    mise_en_service: z.string().describe("AAAA-MM-JJ : date de mise en service, point de départ de l'amortissement."),
    duree_mois: z.number().int().min(1).max(1200).optional().describe("Durée d'amortissement ; par défaut celle de la catégorie."),
    groupe: z.string().trim().max(120).optional().describe("Regroupement affiché, par exemple Mobilier chambre 2."),
    enregistrer: z.boolean().default(false),
  },
  async run(db, args) {
    const workspace = await openYear(db);
    const serviceDate = checkDate(args.mise_en_service, "mise_en_service");
    const defaults = CATEGORY_DEFAULTS[args.categorie];
    const draft: AssetDraft = {
      key: assetSlug(args.libelle),
      label: args.libelle,
      groupLabel: args.groupe ?? "",
      category: args.categorie,
      account: defaults.account,
      depreciationAccount: defaults.depreciationAccount,
      gross: cents(args.montant, "montant"),
      durationMonths: args.categorie === "terrain" ? 0 : (args.duree_mois ?? defaults.durationMonths),
      serviceDate,
    };
    const view = { ...draftView(draft), plan: planRows(draft) };
    if (!args.enregistrer) return { simulation: true, immobilisation: view, rappel: PAYMENT_REMINDER };
    guardAsset(workspace, serviceDate);
    const [id] = await insertDrafts(db, workspace, [draft]);
    return { enregistree: true, id, immobilisation: view, rappel: PAYMENT_REMINDER };
  },
});

const gridLine = z.object({
  libelle: z.string().trim().min(1).max(120),
  categorie: z.enum(["gros_oeuvre", "facade_toiture", "equipements", "agencements", "autre"]),
  quote_part_pourcentage: z.number().min(0).max(100).describe("Part du bâti (prix - terrain + frais), deux décimales au plus."),
  duree_mois: z.number().int().min(12).max(1200),
});

const ventilateAcquisition = tool({
  name: "ventiler_acquisition",
  title: "Ventiler l'achat du bien",
  description:
    "Répartit l'achat du bien en terrain, composants du bâti et mobilier, et calcule les amortissements. Simulation tant que enregistrer n'est pas true. Le bâti vaut prix - terrain + frais incorporés. Grille par défaut : plan_comptable.",
  write: true,
  input: {
    groupe: z.string().trim().min(1).max(120).describe("Nom du bien, par exemple Appartement T3."),
    mise_en_service: z.string().describe("AAAA-MM-JJ : début de la mise en location."),
    prix: z.number().positive().describe("Prix d'achat hors mobilier, terrain compris, en euros."),
    terrain: z.number().min(0).optional().describe("Valeur du terrain en euros."),
    terrain_pourcentage: z.number().min(0).max(100).optional().describe("Sinon, part du prix affectée au terrain (15 par défaut)."),
    frais_incorpores: z.number().min(0).default(0).describe("Frais d'acquisition incorporés (notaire, agence de la vente)."),
    mobilier: z.number().min(0).default(0).describe("Mobilier acheté avec le bien, en euros."),
    duree_mobilier_mois: z.number().int().min(12).max(240).default(DEFAULT_FURNITURE_MONTHS),
    grille: z.array(gridLine).min(1).max(12).optional().describe("Composants du bâti ; quotes-parts totalisant 100."),
    enregistrer: z.boolean().default(false),
  },
  async run(db, args) {
    const workspace = await openYear(db);
    const serviceDate = checkDate(args.mise_en_service, "mise_en_service");
    const price = cents(args.prix, "prix");
    const land =
      args.terrain !== undefined ? cents(args.terrain, "terrain") : Math.round((price * Math.round((args.terrain_pourcentage ?? DEFAULT_LAND_RATIO / 100) * 100)) / 10_000);
    if (land > price) throw new ToolError("Le terrain dépasse le prix.");
    const taken = new Set<string>();
    const grid: readonly GridComponent[] = args.grille
      ? args.grille.map((line) => ({
          key: uniqueKey(assetSlug(line.libelle), taken),
          label: line.libelle,
          category: line.categorie,
          ratio: cents(line.quote_part_pourcentage, `Quote-part ${line.libelle}`),
          durationMonths: line.duree_mois,
          account: CATEGORY_DEFAULTS[line.categorie].account,
          depreciationAccount: CATEGORY_DEFAULTS[line.categorie].depreciationAccount!,
        }))
      : DEFAULT_GRID;
    if (grid.reduce((acc, item) => acc + item.ratio, 0) !== 10_000) throw new ToolError("Les quotes-parts de la grille doivent totaliser 100 %.");
    const drafts = ventilate({
      groupLabel: args.groupe,
      serviceDate,
      price,
      fees: cents(args.frais_incorpores, "frais_incorpores"),
      land,
      furniture: cents(args.mobilier, "mobilier"),
      furnitureMonths: args.duree_mobilier_mois,
      grid,
    });
    const summary = {
      valeur_totale: eur(drafts.reduce((acc, item) => acc + item.gross, 0)),
      terrain_non_amortissable: eur(land),
      dotation_premiere_annee: eur(drafts.reduce((acc, item) => acc + draftFigures(item).first, 0)),
      dotation_annee_pleine: eur(drafts.reduce((acc, item) => acc + draftFigures(item).full, 0)),
      composants: drafts.map(draftView),
      deja_saisi: workspace.assets.filter((item) => item.groupLabel === args.groupe).length,
      financement:
        "Si l'achat tombe dans un exercice suivi, saisir le déblocage du prêt (164000, positif) et l'apport personnel (108000, positif) : l'écriture d'acquisition débite la banque du total à la mise en service.",
    };
    if (!args.enregistrer) return { simulation: true, ...summary };
    guardAsset(workspace, serviceDate);
    const ids = await insertDrafts(db, workspace, drafts);
    return { enregistre: true, ids, ...summary };
  },
});

function findAsset(workspace: Workspace, id: number): Asset {
  const asset = workspace.assets.find((item) => item.id === id);
  if (!asset) throw new ToolError(`Immobilisation ${id} introuvable.`);
  return asset;
}

const updateAsset = tool({
  name: "modifier_immobilisation",
  title: "Modifier une immobilisation",
  description: "Change le libellé, le regroupement ou la durée d'amortissement d'une immobilisation (id lu avec l'outil immobilisations).",
  write: true,
  input: {
    id: z.number().int(),
    libelle: z.string().trim().min(1).max(120).optional(),
    groupe: z.string().trim().max(120).optional(),
    duree_mois: z.number().int().min(1).max(1200).optional(),
  },
  async run(db, args) {
    const workspace = await openYear(db);
    const asset = findAsset(workspace, args.id);
    if (args.duree_mois !== undefined) {
      if (asset.category === "terrain") throw new ToolError("Le terrain ne s'amortit pas.");
      guardAsset(workspace, asset.serviceDate);
    }
    const changes: Partial<typeof assets.$inferInsert> = {};
    if (args.libelle !== undefined) changes.label = args.libelle;
    if (args.groupe !== undefined) changes.groupLabel = args.groupe;
    if (args.duree_mois !== undefined) changes.durationMonths = args.duree_mois;
    if (Object.keys(changes).length === 0) throw new ToolError("Aucune modification demandée.");
    await db.update(assets).set(changes).where(and(eq(assets.id, asset.id), eq(assets.propertyId, workspace.property.id)));
    return { modifiee: asset.id };
  },
});

const removeAsset = tool({
  name: "supprimer_immobilisation",
  title: "Supprimer une immobilisation",
  description: "Supprime définitivement une immobilisation du registre.",
  write: true,
  destructive: true,
  input: { id: z.number().int() },
  async run(db, args) {
    const workspace = await openYear(db);
    const asset = findAsset(workspace, args.id);
    guardAsset(workspace, asset.serviceDate);
    await db.delete(assets).where(and(eq(assets.id, asset.id), eq(assets.propertyId, workspace.property.id)));
    return { supprimee: asset.id, libelle: asset.label };
  },
});

export const TOOLS: Tool[] = [
  dossier,
  synthese,
  listTransactions,
  listAssets,
  liasse,
  chart,
  guide,
  addTransactions,
  categorize,
  split,
  removeTransactions,
  addAsset,
  ventilateAcquisition,
  updateAsset,
  removeAsset,
];
