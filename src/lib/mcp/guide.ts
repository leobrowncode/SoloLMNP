/** Guide de saisie servi par l'outil `guide_lmnp` : règles appliquées par SoloLMNP et cas courants. */

export const GUIDE_TOPICS = [
  "principes",
  "deux_comptes",
  "acquisition",
  "frais_acquisition",
  "emprunt",
  "mobilier",
  "travaux",
  "charges_courantes",
  "amortissement",
  "situation_intermediaire",
] as const;

export type GuideTopic = (typeof GUIDE_TOPICS)[number];

export const GUIDE: Record<GuideTopic, { title: string; body: string }> = {
  principes: {
    title: "Principes de saisie dans SoloLMNP",
    body: `- Périmètre : un bien LMNP au réel simplifié, sans TVA, exercice civil (le premier commence au début d'activité). Pas de cession, pas de LMP, pas de micro-BIC.
- Une transaction est une ligne de banque vue du compte bancaire du LMNP (compte 512000) : montant positif = encaissement, négatif = décaissement. Chaque ligne reçoit un compte du plan (outil plan_comptable).
- Une ligne sans compte est "à catégoriser" et reste exclue du calcul. Le compte IGNORE sort une ligne de l'activité (dépense personnelle, virement interne).
- Les dates doivent tomber dans l'exercice. Une dépense engagée avant le début d'activité (frais préalables au démarrage) se saisit au premier jour de l'exercice, date réelle et pièce en note.
- Les immobilisations (bien, composants, mobilier, gros travaux) ne sont pas des transactions : SoloLMNP génère lui-même l'écriture d'acquisition qui débite la banque du montant total à la date de mise en service. La ligne bancaire qui a payé une immobilisation ne doit donc pas être saisie en charge : la passer en IGNORE, ou ne pas la saisir.
- Écritures, liasse et FEC sont recalculés à chaque lecture : rien à "clôturer" pour voir un résultat (outil synthese).
- Un exercice au statut Déclaré n'est plus modifiable par le connecteur.`,
  },
  deux_comptes: {
    title: "Dépenses et recettes sur deux comptes bancaires",
    body: `SoloLMNP tient un seul compte de banque (512000). Deux façons de traiter un second compte :

Cas A, un compte dédié au LMNP et un compte personnel (le plus courant) :
- Le compte dédié est la banque 512000 : toutes ses lignes se saisissent normalement.
- Une dépense du LMNP payée depuis le compte personnel se saisit avec paye_par = "compte_personnel" (outil ajouter_transactions) : la charge est enregistrée et une ligne d'apport de l'exploitant (108000) du même montant la compense, la banque du LMNP ne bouge pas.
- Un loyer reçu sur le compte personnel : même option, la recette est compensée par un prélèvement de l'exploitant (108000 négatif).
- Un virement du compte personnel vers le compte dédié = apport (108000, positif) ; l'inverse = prélèvement (108000, négatif). Ce ne sont ni des recettes ni des charges.
- Une dépense payée par le compte personnel puis remboursée par virement depuis le compte dédié : saisir une seule fois, soit la ligne du compte dédié catégorisée sur le compte de charge, soit la charge en compte_personnel et le virement en prélèvement 108000.
- Immobilisation payée depuis le compte personnel (meuble, travaux) : l'écriture d'acquisition débite la banque, saisir donc un apport 108000 positif du même montant à la date d'achat.

Cas B, deux comptes servant uniquement au LMNP :
- Saisir les lignes des deux comptes comme une seule banque, le solde d'ouverture banque = somme des deux soldes.
- Les virements entre les deux comptes s'annulent : les passer en IGNORE des deux côtés.

Dans les deux cas, écarter les doublons (même dépense vue sur les deux relevés). ajouter_transactions ignore par défaut une ligne identique déjà saisie (même date, montant, libellé).`,
  },
  acquisition: {
    title: "Achat du bien et financement",
    body: `- Outil ventiler_acquisition : prix du bien hors mobilier (terrain compris), valeur du terrain (non amortissable, 15 % par défaut, à justifier : acte, estimation, ratio local), mobilier acheté avec le bien (valeur de l'acte ou liste estimée), frais d'acquisition incorporés. SoloLMNP répartit le bâti (prix - terrain + frais) en composants (grille par défaut modifiable, voir amortissement).
- Date de mise en service : date à partir de laquelle le bien est proposé à la location (souvent le début d'activité), pas forcément la date de l'acte. L'amortissement court à partir de cette date, au prorata des jours.
- Si l'achat a lieu pendant un exercice suivi, l'écriture d'acquisition débite la banque du total à la mise en service. Saisir le financement pour que la banque reste juste : déblocage du prêt (164000, montant positif, à la date de l'acte même si les fonds vont directement au notaire) et apport personnel (108000, positif) pour la part payée sur fonds propres.
- Si le bien a été acheté avant le premier exercice suivi, il figure dans les soldes d'ouverture : immobilisations avec cumul d'amortissement antérieur, capital restant dû en emprunt d'ouverture (écran Paramètres).
- Toujours simuler d'abord (enregistrer = false), montrer le résultat, puis enregistrer après accord.`,
  },
  frais_acquisition: {
    title: "Frais de notaire, d'agence et droits de mutation",
    body: `Frais d'acquisition du bien : droits d'enregistrement (la plus grosse part des "frais de notaire"), émoluments et débours du notaire, commission de l'agence immobilière de la vente.
- Option 1, incorporation au prix de revient (choix le plus fréquent en LMNP) : les saisir dans frais_incorpores de ventiler_acquisition. Ils sont amortis avec le bâti ; SoloLMNP les affecte aux composants du bâtiment, pas au terrain. Ne pas saisir alors la ligne bancaire correspondante en charge.
- Option 2, charge immédiate de l'exercice d'acquisition : émoluments et commission en 622600 (honoraires), droits d'enregistrement en 635000 (impôts et taxes). Cette charge peut créer un déficit, imputable seulement sur des bénéfices LMNP des dix années suivantes, alors que l'amortissement non déduit (39 C) se reporte sans limite de durée : d'où la préférence habituelle pour l'incorporation.
- L'option est irrévocable : la faire valider une fois pour toutes, et rester cohérent pour les achats suivants.
- Frais de notaire liés au prêt (acte de prêt, hypothèque, privilège de prêteur de deniers) : ce sont des frais d'emprunt, voir le sujet emprunt.
- Agence de location (mise en location, gestion) : charge 622000, pas des frais d'acquisition.`,
  },
  emprunt: {
    title: "Emprunt, courtage, frais bancaires",
    body: `- Frais d'emprunt : frais de dossier, courtage, garantie (caution type Crédit Logement pour la part non restituable, hypothèque ou PPD), frais d'acte de prêt. Déductibles en charge l'année du paiement : 627000 (frais bancaires) ou 622600 pour les honoraires du courtier. L'étalement sur la durée du prêt est possible fiscalement mais n'est pas géré par l'outil.
- Part restituable d'une caution mutuelle (fonds mutuel de garantie) : pas une charge, la saisir en 108000 (sortie de l'exploitant) ou IGNORE.
- Échéance de prêt : ventiler la ligne bancaire (outil ventiler_transaction) en capital 164000 (non déductible), intérêts 661000 et assurance emprunteur 616000, d'après le tableau d'amortissement du prêt. Intérêts intercalaires ou de préfinancement : 661000.
- Déblocage des fonds : 164000 positif. Remboursement anticipé : 164000 négatif, les indemnités en 661000.
- Frais de tenue du compte dédié, carte, commissions : 627000. Frais du compte personnel : hors activité.`,
  },
  mobilier: {
    title: "Mobilier et équipements",
    body: `- Élément dont la valeur unitaire dépasse 500 € HT : immobilisation catégorie mobilier, amortie sur 5 à 10 ans (84 mois par défaut) à partir de sa mise en service (achat ou mise en location si plus tardive). Outil ajouter_immobilisation.
- Élément de 500 € ou moins : charge immédiate 606300 (petit équipement), même pour la vaisselle, le linge, le petit électroménager.
- Le seuil s'apprécie par élément ; un ensemble indissociable (cuisine équipée posée, salon vendu en lot) compte comme un seul élément.
- Rappel : la ligne bancaire d'un meuble immobilisé ne se saisit pas en charge (IGNORE), car l'écriture d'acquisition débite déjà la banque. Payé sur le compte personnel : ajouter un apport 108000 du même montant.
- Une facture groupée (plusieurs meubles) peut être ventilée : la part des éléments de 500 € ou moins en 606300 via ventiler_transaction, le reste en immobilisations avec la ligne restante en IGNORE.`,
  },
  travaux: {
    title: "Travaux",
    body: `- Entretien et réparation (remise en état, peinture, remplacement à l'identique d'un élément sans changer la structure, dépannage) : charge 615200 l'année du paiement, quel que soit le montant.
- Amélioration, agrandissement, transformation, ou remplacement d'un composant (cuisine, salle de bain, électricité, fenêtres, toiture) : immobilisation amortie, outil ajouter_immobilisation avec la catégorie qui correspond (agencements 10 à 15 ans, equipements 15 à 25 ans, facade_toiture 20 à 25 ans). La ligne bancaire passe alors en IGNORE.
- Travaux de rénovation importants réalisés juste après l'achat et avant la mise en location : ils suivent les mêmes règles ; les immobiliser à la date de fin des travaux ou de mise en location.
- Facture mixte : ventiler entre la part entretien (615200) et la part immobilisée.
- Garder devis et factures : la distinction entretien ou amélioration est la question la plus contrôlée.`,
  },
  charges_courantes: {
    title: "Charges et recettes courantes",
    body: `Recettes :
- Loyers et compléments de loyer meublé : 706000. Charges refacturées aux locataires (provisions, forfait, TEOM refacturée) : 708000.
- Dépôts de garantie : 165000 (encaissement positif, restitution négative), ni recette ni charge. Une retenue sur dépôt pour dégradations devient une recette 758000.

Charges déductibles :
- Charges de copropriété : 614000 (la part récupérable refacturée apparaît en recette 708000).
- Taxe foncière : 635120. CFE : 635110. Autres impôts liés au bien : 635000.
- Assurance propriétaire non occupant, loyers impayés, emprunteur : 616000.
- Eau, électricité, gaz payés par le bailleur : 606100. Internet : 626000.
- Ménage, entretien courant, petites réparations : 615000 ou 615200.
- Gestion locative, agence de location : 622000. Expert-comptable, logiciel, centre ou organisme de gestion agréé : 622600. Annonces : 623000.
- Déplacements pour le bien (frais réels justifiés) : 625100. Frais bancaires du compte dédié : 627000.

Non déductibles : remboursement du capital d'emprunt (164000), dépenses personnelles, amendes, taxe d'habitation de l'occupant.`,
  },
  amortissement: {
    title: "Amortissement et plafond de l'article 39 C",
    body: `- Amortissement linéaire au prorata des jours depuis la mise en service. Le terrain ne s'amortit pas.
- Grille de composants par défaut de SoloLMNP (modifiable, ce n'est pas un barème légal) : gros oeuvre 40 % sur 40 ans, toiture 10 % sur 25 ans, façade et menuiseries 10 % sur 20 ans, électricité 10 % sur 20 ans, plomberie 10 % sur 20 ans, agencements 20 % sur 15 ans ; terrain 15 % du prix ; mobilier 7 ans.
- Plafond 39 C : l'amortissement déductible d'un exercice est limité à recettes moins autres charges (jamais négatif). L'amortissement ne peut ni créer ni augmenter un déficit. La part non déduite part en stock, reportable sans limite de durée, et s'impute en priorité sur les exercices suivants dans la même limite.
- Déficit LMNP (charges hors amortissement supérieures aux recettes) : imputable uniquement sur les bénéfices de location meublée non professionnelle des dix années suivantes.
- Résultat fiscal 0 avec du stock 39 C est la situation normale d'un LMNP au réel les premières années.
- Cession (hors périmètre de l'outil) : depuis la loi de finances pour 2025, les amortissements déduits sont réintégrés dans le calcul de la plus-value.
- Outils utiles : immobilisations (plan par composant), ajouter_immobilisation et ventiler_acquisition avec enregistrer = false pour simuler.`,
  },
  situation_intermediaire: {
    title: "Avancer sur un semestre avant la fin de l'exercice",
    body: `Ordre conseillé pour le premier semestre :
1. dossier : vérifier le début d'activité, les dates de l'exercice et les soldes d'ouverture.
2. Acquisition : ventiler_acquisition en simulation, arbitrer terrain, frais et mobilier, puis enregistrer. Saisir le financement (164000, 108000).
3. Transactions du compte dédié (ajouter_transactions), puis celles du compte personnel qui concernent le bien (paye_par = compte_personnel).
4. Ventiler chaque échéance de prêt (ventiler_transaction) et catégoriser le reste (categoriser_transactions, transactions avec a_categoriser = true).
5. Mobilier et travaux : immobiliser ce qui doit l'être, passer les lignes bancaires correspondantes en IGNORE.
6. synthese avec au = fin du semestre (par exemple 2026-06-30) : résultat et amortissement proratisés à cette date, contrôles. Les chiffres sont indicatifs : le plafond 39 C et les déficits se jugent sur l'exercice complet.
Le second semestre se saisit ensuite dans le même exercice ; rien n'est figé tant que l'exercice n'est pas Déclaré.`,
  },
};

export function guideText(topic?: GuideTopic): string {
  const topics = topic ? [topic] : GUIDE_TOPICS;
  const text = topics.map((key) => `## ${GUIDE[key].title}\n\n${GUIDE[key].body}`).join("\n\n");
  return `${text}\n\nCes règles décrivent la pratique courante et le fonctionnement de SoloLMNP ; en cas de doute sur un cas particulier, faire confirmer par un expert-comptable.`;
}

export const SERVER_INSTRUCTIONS = `SoloLMNP tient la comptabilité d'un bien LMNP au réel simplifié (liasse 2031/2033, FEC).
- Avant de conseiller une saisie, lire guide_lmnp (sujet utile) et plan_comptable ; pour les chiffres, lire dossier puis synthese.
- Montants en euros, deux décimales au plus. Transactions : positif = encaissement, négatif = dépense, vu du compte bancaire du LMNP.
- Avant tout outil d'écriture, présenter à l'utilisateur ce qui sera enregistré (lignes, comptes, montants) et attendre son accord. Les outils d'immobilisation simulent tant que enregistrer n'est pas true.
- Une immobilisation génère sa propre écriture de paiement : ne jamais saisir en charge la ligne bancaire qui l'a payée.`;
