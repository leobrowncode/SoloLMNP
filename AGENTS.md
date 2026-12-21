# AGENTS.md

## Contrat
- `SPEC.md` est le périmètre v2. Hors spec = refus. Léo est le seul arbitre.
- Ne pas modifier `fiscal/*/forms/` ni `golden/` sans golden test qui prouve le changement.
- Aucun code copié d'OpenLMNP (AGPL) ni de LMNP.ai. Jamais de secret en dur.

## Stack v2
- Next.js 16 App Router, TypeScript strict, Tailwind v4, IBM Plex Sans/Mono (jamais Inter). Style doux d'OpenMetrics : cartes `shadow-soft` sans bordure, pastilles `pillItemClass`, action principale noire.
- Drizzle ORM + Neon Postgres. Sans `DATABASE_URL` hors production : PGlite en mémoire, dossier démo.
- Auth : Google OIDC (PKCE) réservé à `AUTH_EMAIL`, `GOOGLE_CLIENT_ID/SECRET`, cookie HMAC `AUTH_SECRET`.
- Montants en centimes entiers (`Cents`), arrondi au demi supérieur en BigInt.

## Commandes
- `npm run dev` (démo), `npm run build`, `npm run lint`, `npm run typecheck`, `npm test`.
- `npm run db:generate` (migration Drizzle), `npm run db:migrate`.
- `npm run screenshots` : Playwright sur un build de production, captures dans `e2e/captures/`.
- Vercel : `vercel.json` lance `npm run vercel-build` (migrations puis `next build`).

## Carte
- `src/lib/engine/` : moteur fiscal pur (39 C, déficits, amortissements, écritures, liasse, FEC). Aucun import DB.
- `src/lib/csv/` : import bancaire, `src/lib/db/` : schéma et client, `src/lib/demo/` : dossier Mérignac 2026.
- `src/lib/auth/` : session et flux Google. `src/proxy.ts` : garde des routes. `src/lib/mcp/` : connecteur MCP `/api/mcp` et son OAuth.
- `src/app/(app)/` : écrans, `src/app/actions/` : server actions, `src/app/api/` : exports.
- `golden/` : oracle Python v1 figé. `fiscal/` : sources des cases 2025. `drizzle/` : migrations SQL.
- `tests/` : Vitest. `e2e/` : Playwright. `docs/ARCHITECTURE.md` : schémas Mermaid.

## Conventions
- Le moteur reçoit un `YearInput` et rend tout : jamais d'écriture stockée, tout est dérivé.
- États : Brouillon, Vérifié, Déclaré. Formulaires client : `submitAction` (garde la saisie en erreur).
- Zéro texte explicatif affiché : explications dans `InfoTip` (i). Ni tiret cadratin ni demi-cadratin.

## Messages de commit
- PR brouillon avant le premier push; objet `#<numero> <type>:`; corps `Nouvelles fonctionnalités produit :` ou `aucune` + `Technique :`. Voir `.cursor/rules/commits-numero-pr.mdc`.

## Pièges connus
- `next dev` réécrit AGENTS.md sauf `agentRules: false` et `experimental.agentUpgrade: false` dans `next.config.ts`.
- Google exige une URI de redirection exacte : une preview Vercel non déclarée ne peut pas se connecter.
- `<form action>` de React 19 vide les champs après l'action : passer par `submitAction`.
- Cases 2026 = nomenclature 2025 (millésime non publié). FEC de référence en CR LF (`.gitattributes`).
