# Architecture

Une application Next.js (App Router) déployée sur Vercel. Les écrans sont des composants serveur qui lisent le dossier dans Neon, le passent au moteur fiscal et affichent le résultat. Les modifications passent par des server actions. Rien de calculé n'est stocké : écritures, liasse et FEC sont recalculés à chaque lecture depuis les données saisies.

## Vue d'ensemble

```mermaid
flowchart LR
  navigateur[Navigateur] -->|HTTPS| proxy[src/proxy.ts<br/>session HMAC]
  proxy --> pages["Écrans<br/>src/app/(app)"]
  proxy --> api[Routes d'export<br/>src/app/api/export]
  pages -->|formulaires| actions[Server actions<br/>src/app/actions]
  pages --> workspace[src/lib/workspace.ts<br/>lecture du dossier]
  api --> workspace
  actions -->|Zod puis Drizzle| db
  workspace -->|Drizzle| db[(Neon Postgres<br/>ou PGlite démo)]
  workspace --> engine[Moteur fiscal pur<br/>src/lib/engine]
  engine --> sorties[Écritures, liasse,<br/>FEC, contrôles]
  navigateur -->|CSV lu localement| csv[src/lib/csv<br/>import bancaire]
  csv -->|lignes retenues| actions
```

| Couche | Dossier | Rôle |
| --- | --- | --- |
| Garde | `src/proxy.ts`, `src/lib/auth/` | Cookie de session signé, redirection vers `/connexion`, 401 sur les API, 503 si la configuration est incomplète |
| Écrans | `src/app/(app)/` | Tableau de bord, Transactions, Immobilisations, Liasse, Export, Paramètres |
| Mutations | `src/app/actions/` | Validation Zod, écriture Drizzle, revalidation du cache Next |
| Données | `src/lib/db/`, `drizzle/` | Schéma, migrations SQL, client Neon ou PGlite |
| Dossier | `src/lib/workspace.ts` | Charge un exercice et le traduit en `YearInput` pour le moteur |
| Moteur | `src/lib/engine/` | Fonctions pures, sans base ni Next, testées contre l'oracle Python |
| Import | `src/lib/csv/` | Encodage, séparateur, colonnes, montants, doublons, règles de catégorisation |

## Données

```mermaid
erDiagram
  properties ||--o{ fiscal_years : "exercices"
  properties ||--o{ assets : "immobilisations"
  properties ||--o{ category_rules : "règles"
  fiscal_years ||--o{ transactions : "lignes de banque"
  fiscal_years ||--o{ carryforwards : "reports d'ouverture"
  properties {
    text name
    text siret
    date activity_start
  }
  fiscal_years {
    int year
    date start_date
    date end_date
    text status
    bigint opening_bank_cents
    bigint opening_loan_cents
  }
  assets {
    text category
    bigint gross_cents
    int duration_months
    date service_date
    bigint prior_depreciation_cents
  }
  transactions {
    date date
    text label
    bigint amount_cents
    text account
    text group_id
  }
  carryforwards {
    text kind
    int origin_year
    bigint amount_cents
  }
```

Les montants sont des centimes entiers. Le signe d'une transaction est celui de la banque (positif = encaissement). Un compte `IGNORE` sort la ligne du calcul (dépense personnelle, achat déjà immobilisé) ; un compte vide la laisse à catégoriser. Une ligne ventilée (échéance de prêt) devient plusieurs lignes d'un même `group_id`, qui gardent le montant bancaire d'origine pour la détection des doublons.

## Flux fiscal d'un exercice

```mermaid
flowchart TD
  saisie[Paramètres, reports, immobilisations,<br/>transactions catégorisées] --> input[YearInput]
  input --> ledger[buildLedger<br/>à-nouveaux, apport, emprunt,<br/>acquisitions, banque, dotations]
  ledger --> nets[Soldes par compte]
  nets --> produits[Produits 7x]
  nets --> charges[Charges 6x hors 681]
  nets --> dotations[Dotations 681<br/>prorata des jours]
  produits --> lmnp
  charges --> lmnp
  dotations --> lmnp
  stocks[Stock 39 C par année<br/>Déficits par année d'origine] --> lmnp
  lmnp[applyLmnp] --> capacite["Capacité = max(0, produits moins charges)"]
  capacite --> cap[Dotations de l'année déduites<br/>dans la limite de la capacité]
  cap --> report39c[Excédent ajouté au stock 39 C,<br/>sans limite de durée]
  cap --> anciens[Reste de capacité : stock 39 C<br/>consommé, plus ancien d'abord]
  anciens --> avant[Résultat avant déficits]
  avant --> signe{Positif ?}
  signe -->|non| deficit[Déficit LMNP de l'année,<br/>reportable 10 ans]
  signe -->|oui| imputation["Déficits de moins de 10 ans imputés,<br/>plus ancien d'abord, les autres expirent"]
  imputation --> resultat[Résultat fiscal]
  deficit --> liasse
  resultat --> liasse[buildLiasse<br/>2031, 2033-A à D, 2042-C-PRO]
  ledger --> fec[renderFec puis validateFec<br/>18 zones, équilibre, chronologie]
  report39c --> suivant[nextYearInput<br/>reports de N+1]
  deficit --> suivant
  liasse --> controles[Contrôles : bilan, immobilisations,<br/>FEC, SIREN, seuil LMP, loyers]
  fec --> controles
```

`computeYear` enchaîne ces étapes et rend un `YearResult` unique, utilisé par tous les écrans et exports. `nextYearInput` construit les reports de l'exercice suivant (soldes de clôture, stocks 39 C et déficits restants, cumuls d'amortissement).

## Connecteur MCP

```mermaid
sequenceDiagram
  participant C as Claude
  participant S as SoloLMNP
  participant G as Google
  C->>S: POST /api/mcp sans jeton
  S-->>C: 401, métadonnées .well-known
  C->>S: POST /api/oauth/register (client public)
  C->>S: GET /oauth/autoriser (PKCE)
  S->>G: connexion si pas de session
  S-->>C: code signé, après « Autoriser »
  C->>S: POST /api/oauth/token
  C->>S: POST /api/mcp, Bearer
```

`src/lib/mcp/oauth.ts` ne stocke rien : client, code et jetons sont des charges HMAC signées avec `AUTH_SECRET`, les jetons sont liés à l'URL de `/api/mcp`. `src/lib/mcp/tools.ts` lit le dossier par `loadWorkspace` et le moteur, et écrit avec les mêmes fonctions que les server actions (`src/lib/dossier.ts`). Chaque requête crée un serveur MCP sans session.

## Oracle

Le moteur Python v1 a été retiré du dépôt. Ses sorties figées restent dans `golden/` : dossiers d'entrée, `expected.json` relu à la main et FEC de référence. `tests/golden.test.ts` rejoue chaque dossier dans le moteur TypeScript et compare au centime. `tests/integration.test.ts` vérifie que le dossier de démonstration chargé en base produit les mêmes chiffres 2026.

## Modes d'exécution

| Contexte | Base | Connexion |
| --- | --- | --- |
| `npm run dev`, preview sans Neon | PGlite en mémoire, dossier Mérignac 2026, bandeau « Mode démo » | Ouverte |
| Preview ou local avec `DATABASE_URL` | Neon | Obligatoire, sinon 503 |
| Production (`VERCEL_ENV=production`) | Neon, obligatoire | Obligatoire, sinon 503 |

Au build Vercel, `scripts/vercel-build.mjs` applique les migrations `drizzle/` sur `DATABASE_URL_UNPOOLED` avant `next build`, et échoue en production si aucune base n'est configurée.
