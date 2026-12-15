# SENTINEL | Market Intelligence Terminal

Application web privée de surveillance des marchés en temps réel. Cahier des charges de référence : `PROMPT-TRADING.md` (lots 1 à 5). Suivi : `PROGRESSION.md` (étapes, tests, prochaine action), `SOURCES.md` (état de chaque API), `docs/ARCHITECTURE.md`.

## Règles du projet

- Répondre et écrire l'interface, la documentation et les commentaires **en français**. Garder la signature « Market Intelligence Terminal » en anglais.
- Budget de **0 € par mois** : aucune offre payante, jamais de passage automatique à un palier payant.
- **Données de marché publiques et réelles uniquement** : aucune donnée fictive dans l'application, y compris au premier lancement. Les jeux simulés ou enregistrés sont réservés aux tests (`packages/adapters/fixtures`).
- Aucune connexion à un compte d'exchange, aucun wallet, aucune clé de trading, aucun ordre.
- **Aucun secret dans Git, le navigateur, les URL ou les captures.** Les secrets (Telegram, FRED, CoinGecko) restent côté Worker (`.dev.vars` en local, `wrangler secret` en production).
- Ne rien publier, ne souscrire à rien et n'envoyer aucun message réel sans l'accord de l'utilisateur.
- Ne jamais confondre USD, USDC et USDT, ni dernier échange, indice et prix mark. Toujours afficher la devise et l'origine des données.
- Tester les restrictions géographiques sans les contourner (Binance et Bybit refusent les adresses américaines).

## Organisation

Monorepo npm : `apps/web` (React 19, Vite, Tailwind, Lightweight Charts), `apps/worker` (Cloudflare Worker, Hono), `packages/core` (logique pure : EMA, croisements, indicateurs, niveaux, NYSE, fuseaux), `packages/adapters` (un adaptateur indépendant par exchange, schémas Zod).

## Commandes

- `npm run maj` : récupère la dernière version et installe les dépendances.
- `npm run dev` : web (http://127.0.0.1:5173) et Worker local.
- `npm run check` : typage, lint, tests et build. À passer avant chaque commit.

## Conventions

- TypeScript strict, imports avec suffixe `.ts`, pas de `any` ni d'assertion non nulle.
- Toute règle métier vit dans `packages/core` avec ses tests ; le graphique, le scanner et les alertes partagent le même moteur.
- Vérifier le rendu dans un navigateur à 390, 1440 et 1920 px, sans débordement horizontal.
- Mettre à jour `PROGRESSION.md` et `SOURCES.md` à chaque étape. Documenter ce qui n'a pas pu être testé.
- Environnement : Windows (PowerShell) et iPhone. Node 24 requis.

## Skills à utiliser

- Interface et accessibilité : `frontend-design`, `design:accessibility-review` (avant de livrer un écran).
- Worker et déploiement : `cloudflare:workers-best-practices`, `cloudflare:wrangler`.
- Sécurité : `security-review` avant chaque étape qui touche aux secrets, au Worker ou aux alertes.
- Skills de finance (`equity-research`, `finance`, conseillers) : seulement pour structurer des faits (calendrier d'événements, briefing de 9 h 30). SENTINEL ne donne jamais de conseil d'investissement, de recommandation d'achat ou de vente, ni d'ordre.
- Exception décidée par l'utilisateur le 15/12/2026 : l'indicateur BTC5m du graphique reproduit à l'identique son script Pine `BTC5m.pine`, signaux ACHAT / VENTE, entrée, SL, TP et taille compris. Affichage seulement : aucun ordre, aucune connexion à une plateforme. Même décision le 15/12/2026 pour le « Labo 2 pour 1 » : méthodes publiques fixées à l'avance, testées sur données jamais vues, suivi papier d'un réglage choisi par l'utilisateur, même présentation que BTC5m ; Claude n'y désigne aucune méthode comme bonne à trader. Les autres indicateurs restent neutres.
