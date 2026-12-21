# SoloLMNP

Comptabilité et liasse fiscale d'un bien LMNP au réel simplifié, en ligne. Une colocation meublée, un utilisateur, un exercice civil à la fois à partir de 2026.

SoloLMNP calcule ; l'utilisateur recopie la liasse sur impots.gouv.fr et la signe. Rien n'est télétransmis. Le millésime 2026 de la liasse n'étant pas publié, les numéros de cases sont ceux de 2025.

Le périmètre est dans [SPEC.md](SPEC.md), l'architecture dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Écrans

| Écran | Contenu |
| --- | --- |
| Tableau de bord | Recettes, charges, amortissements déduits, résultat fiscal, répartition des charges, seuil LMP, stocks 39 C et déficits, contrôles, bilan |
| Transactions | Saisie, import CSV bancaire, catégorisation, ventilation des échéances de prêt |
| Immobilisations | Ventilation par composants, plan d'amortissement au prorata des jours |
| Liasse | 2031, 2033-A à 2033-D, aide 2042-C-PRO, cases à recopier |
| Export | FEC et notice, liasse CSV, sauvegarde JSON, état de l'exercice |
| Paramètres | Bien, SIRET, exercice, reports d'ouverture, règles de catégorisation, URL du connecteur Claude |

## Développer

Node.js 24 (`.node-version`).

```sh
npm ci
npm run dev
```

Sans `DATABASE_URL`, l'application démarre sur une base PGlite en mémoire, chargée avec le dossier de démonstration Mérignac 2026, et sans connexion. Les modifications sont perdues au redémarrage.

| Commande | Rôle |
| --- | --- |
| `npm run lint` / `npm run typecheck` | ESLint, TypeScript strict |
| `npm test` | Vitest : moteur, oracle Python, FEC, CSV, authentification, intégration |
| `npm run build` | Build de production Next.js |
| `npm run screenshots` | Playwright sur le build de production, captures dans `e2e/captures/` |
| `npm run db:generate` | Nouvelle migration Drizzle après un changement de `src/lib/db/schema.ts` |
| `npm run db:migrate` | Applique les migrations sur `DATABASE_URL_UNPOOLED` (ou `DATABASE_URL`) |

## Déployer sur Vercel

1. Importer le dépôt dans Vercel (framework Next.js, `vercel.json` fixe l'installation et le build).
2. Ajouter Neon depuis le Marketplace Vercel : `DATABASE_URL` et `DATABASE_URL_UNPOOLED` sont injectées.
3. Dans Google Cloud (API et services > Identifiants), créer un client OAuth de type "Application Web" avec l'URI de redirection `https://<domaine>/api/auth/google/callback`.
4. Renseigner les variables ci-dessous puis déployer. `npm run vercel-build` applique les migrations puis construit.

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL` | URL Neon poolée |
| `DATABASE_URL_UNPOOLED` | URL Neon directe, pour les migrations |
| `AUTH_EMAIL` | Seul compte Google autorisé |
| `AUTH_SECRET` | 32 caractères aléatoires au moins (`openssl rand -base64 32`) |
| `GOOGLE_CLIENT_ID` | Identifiant du client OAuth Google |
| `GOOGLE_CLIENT_SECRET` | Code secret du client OAuth Google |

Google exige une URI de redirection exacte : une preview Vercel ne peut se connecter que si son domaine est ajouté au client OAuth.

Dès qu'une base est branchée (preview comprise), et toujours en production, une variable d'authentification manquante bloque l'application (503) au lieu d'ouvrir le dossier. En preview sans base, le mode démo s'active avec un bandeau, sans connexion.

## Connecter Claude (MCP)

`/api/mcp` est un serveur MCP (HTTP streamable). Claude peut y lire le dossier, calculer une situation à une date (par exemple le 30 juin), répondre sur l'amortissement et les charges à partir d'un guide de saisie LMNP, et enregistrer transactions et immobilisations après accord.

- Claude (web ou Desktop) : Paramètres > Connecteurs > Ajouter un connecteur personnalisé, URL `https://<domaine>/api/mcp`, puis connexion Google et écran « Autoriser ».
- Claude Code : `claude mcp add --transport http sololmnp https://<domaine>/api/mcp`, puis `/mcp` pour s'authentifier.

L'OAuth (enregistrement dynamique, PKCE) réutilise la connexion Google : aucune variable de plus. Redirections acceptées : Claude et la boucle locale, plus les origines listées dans `MCP_REDIRECT_ORIGINS` (séparées par des virgules). Jeton d'accès d'une heure, rafraîchi 30 jours glissants ; changer `AUTH_SECRET` révoque tous les accès. Aucune écriture sur un exercice Déclaré. En mode démo, le point est ouvert sans jeton.

## Dossiers de référence

`golden/` contient trois dossiers fictifs et le dossier Mérignac 2024-2026, calculés par l'ancien moteur Python. Les tests vérifient que le moteur TypeScript retrouve leurs sorties au centime, FEC compris.

## Licence

[LICENSE](LICENSE).
