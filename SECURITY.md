# Politique de sécurité

Signaler confidentiellement une vulnérabilité au mainteneur du dépôt. SoloLMNP aide à préparer une déclaration ; il ne la remplace pas et n'envoie rien à l'administration.

## Accès

- Un seul utilisateur : le compte Google `AUTH_EMAIL`. Aucun mot de passe n'est stocké par SoloLMNP.
- Connexion OpenID Connect Google, flux code avec PKCE S256, `state` et `nonce` gardés dans un cookie signé de 10 minutes limité à `/api/auth/google`. Le jeton d'identité est reçu directement de Google en TLS ; `iss`, `aud`, `exp`, `nonce`, `email_verified` et l'adresse sont vérifiés.
- La session est un cookie `httpOnly`, `secure` en production, `SameSite=Lax`, signé HMAC-SHA256 avec `AUTH_SECRET` (32 caractères au moins) et valable 30 jours. Changer `AUTH_SECRET` révoque toutes les sessions.
- `src/proxy.ts` garde toutes les pages et les API. La lecture du dossier, chaque server action et chaque route d'export revérifient la session côté serveur (`requireUser`).
- Sans base, hors production, l'application sert un dossier de démonstration en mémoire, sans connexion, signalé par un bandeau. Dès que `DATABASE_URL` est défini, et toujours en production, une variable d'authentification manquante donne une erreur 503.

## Données

- Aucun secret dans le dépôt : `.env*` est ignoré, `.env.example` ne contient que des noms. Les valeurs vont dans les variables d'environnement Vercel.
- Requêtes Drizzle paramétrées. Entrées validées par Zod côté serveur, montants en centimes entiers.
- L'import CSV est lu dans le navigateur ; seules les lignes retenues sont envoyées, puis revalidées.
- Relevés bancaires et FEC réels exclus de Git (`*.csv`, `*FEC*.txt`), sauf les fichiers fictifs de `golden/` et `public/exemples/`.
- En-têtes : `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`. Pages en `noindex`.

## Sauvegarde

La sauvegarde JSON de la page Export contient tout le dossier : la traiter comme une pièce comptable (stockage chiffré, hors dépôt). Neon conserve en plus l'historique de la base selon l'offre choisie.
