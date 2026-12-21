# SoloLMNP v2

Contrat produit. Une demande hors de cette page est refusée. Léo est le seul arbitre.

## Promesse

Un bien LMNP au réel simplifié, une colocation meublée à Mérignac, tenu en ligne exercice par exercice à partir de 2026. L'outil calcule la liasse et le FEC, l'utilisateur recopie et signe. Aucun envoi à l'administration, aucun libellé « certifié ».

Application web Next.js hébergée sur Vercel, base Neon Postgres, un seul utilisateur autorisé par variable d'environnement. Pas de version locale à installer : `npm run dev` sert uniquement au développement, sur un dossier de démonstration en mémoire.

## Dans la v2

1. Paramètres : bien, adresse, SIRET (SIREN contrôlé par clé de Luhn), régime réel simplifié, dates d'exercice, reports d'ouverture (amortissements 39 C non déduits par année d'origine, déficits LMNP des dix années précédentes, immobilisations existantes et leur cumul d'amortissement, soldes de banque, d'emprunt et de dépôts de garantie).
2. Transactions : saisie manuelle, import CSV bancaire (détection de l'encodage et du séparateur, association des colonnes, aperçu, doublons écartés, catégorisation par règles modifiable ligne par ligne), ventilation d'une ligne (échéance de prêt en capital, intérêts, assurance).
3. Immobilisations : ventilation d'une acquisition en composants (terrain, gros oeuvre, façade et toiture, équipements techniques, agencements, mobilier) avec quotes-parts et durées par défaut modifiables, amortissement linéaire au prorata des jours, plan d'amortissement.
4. Moteur fiscal pur et testé : plafond de l'article 39 C, report illimité des amortissements non déduits, déficits LMNP reportables dix ans par année d'origine, suivi du seuil LMP de 23 000 EUR de recettes, contrôles de cohérence (bilan équilibré, écritures équilibrées, lignes à catégoriser).
5. Liasse : 2031, 2033-A, 2033-B, 2033-C, 2033-D et aide à la saisie 2042-C-PRO, chaque case reliée à ses comptes. Le millésime 2026 n'étant pas publié, les numéros de cases sont ceux de la liasse 2025, ce que signale une info-bulle.
6. Export : FEC (18 zones, UTF-8, tabulation, numérotation continue et chronologique, chaque écriture équilibrée, nom `<SIREN>FEC<AAAAMMJJ>.txt`) avec sa notice descriptive et son empreinte SHA-256, liasse en CSV, sauvegarde JSON du dossier.
7. Exercices : passage à l'exercice suivant avec reprise des reports. États Brouillon, Vérifié, Déclaré.
8. Connecteur MCP pour Claude (`/api/mcp`, OAuth adossé à la connexion Google) : lecture du dossier, synthèse à une date donnée (situation intermédiaire), guide de saisie LMNP, saisie et catégorisation des transactions, ventilation, immobilisations avec simulation du plan d'amortissement. Aucune écriture sur un exercice Déclaré.

## Hors v2

Coffre de justificatifs PDF, gestion des locataires et des quittances, télétransmission EDI, plusieurs biens, LMP, micro-BIC, TVA, cession et plus-value, multi-utilisateur.

## Critères

- Le moteur TypeScript retrouve au centime les sorties figées du moteur Python v1 (`golden/`).
- Le FEC produit passe le validateur intégré et les tests automatisés.
- `npm run lint`, `npm run typecheck`, `npm test` et `npm run build` sont verts en CI.
- En production sans base, ou avec une base mais sans les trois variables d'authentification, l'application refuse de servir (503). Seule la démo en mémoire s'ouvre sans connexion.

## Règle de travail

Ne pas modifier `fiscal/*/forms/` ni les dossiers `golden/` sans un golden test qui prouve le changement.
