# Progression

## Étape 1 — Socle (terminée le 13/12/2026)

Fait :

- Monorepo npm : `apps/web`, `apps/worker`, `packages/core`.
- TypeScript 6 strict (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), ESLint 10 + typescript-eslint, Prettier, Vitest 5.
- Moteur EMA et détection des croisements 9/26 dans `packages/core`, conforme à la règle du cahier des charges (égalité comptée « avant » le croisement, bougies clôturées uniquement), préchauffage documenté (`EMA_WARMUP_BARS = 260`).
- Worker Hono avec `/api/health`, en-têtes de sécurité, aucune valeur de secret exposée.
- Interface : thème SENTINEL (couleurs, coins, chiffres tabulaires, courbes topographiques), symbole radar et favicon, en-tête avec horloge locale, état du service local et du réseau, disposition 1440 × 900 et mobile, écran « À propos ». États vides explicites, aucune donnée simulée.
- Politique CSP injectée dans le build (pas en développement, où React a besoin d'un script en ligne).
- `npm run dev` unique sur 127.0.0.1 (ports 5173 et 8787).

Tests réellement exécutés :

- `npm run typecheck` : OK.
- `npm run lint` : OK, 0 avertissement.
- `npm test` : 15 tests sur 3 fichiers, tous réussis.
- `npm run build` : OK (interface 70,9 Ko gzip ; Worker 13,7 Ko gzip en dry-run).
- `npm run dev` : `/api/health` répond via le proxy Vite ; rendu vérifié dans Chrome sans erreur console ni débordement horizontal à 390, 1440 et 1920 px.

Obstacles :

- Aucun. La télémétrie de Wrangler est désactivée (`send_metrics: false`).
- La lisibilité du favicon à 16 px n'a été contrôlée qu'à l'œil à 28 px ; contrôle à 16 px prévu avec les icônes PWA (étape 3).

## Étape 2 — Parcours BTC Hyperliquid (terminée le 13/12/2026)

Fait :

- `packages/adapters` : adaptateur Hyperliquid (REST + WebSocket), chaque réponse validée par Zod. Rejet des messages d'un autre actif ou intervalle, désabonnement et rejet des messages tardifs au changement de marché, reconnexion progressive (1, 2, 5, 10, 30 s), rattrapage REST après reconnexion, ping toutes les 30 s.
- `packages/core` : fusion des bougies (dédoublonnage par heure d'ouverture, insertion des trous), bougies clôturées, détection des trous ; fuseaux IANA sans dépendance ; calendrier officiel NYSE 2026–2028 (fériés, séances écourtées) ; funding natif, équivalent simple 8 h et annualisé, prochain paiement.
- Interface : graphique TradingView Lightweight Charts (bougies, volume, EMA 9 turquoise et 26 orange, logo d'attribution conservé), sélecteurs BTC/ETH/SOL/HYPE et 5m/15m/1h/4h/1d, dernier échange, dernière clôture confirmée, compte à rebours de clôture ; carte NYSE (état, compte à rebours, heure de New York, prochaine séance, férié, séance écourtée) ; carte dérivés (mark, oracle, variation 24 h glissantes, funding estimé, équivalent 8 h, annualisé, prochain paiement, dernier réalisé, OI en BTC et en USDC, volume 24 h) ; état du flux dans l'en-tête (en direct, reconnexion, périmé après 90 s, indisponible).
- Aucune donnée simulée : les jeux de données de `packages/adapters/fixtures` sont des réponses réelles enregistrées, utilisées uniquement par les tests.

Tests réellement exécutés :

- `npm run check` : typage, lint, 40 tests (EMA, croisements, fusion des bougies, fuseaux et décalage Paris/New York de mars, fériés, séance écourtée, hors couverture, funding, adaptateur REST et WebSocket avec reconnexion), build.
- API réelles interrogées depuis l'environnement de développement : REST et WebSocket Hyperliquid.
- Navigateur (Chrome) avec données en direct : flux « en direct », changement BTC 1h → ETH 5m sans erreur, aucun débordement horizontal à 390, 1440 et 1920 px.

Limites connues :

- Binance n'est pas encore branché (étape 3).
- Les séances écourtées 2027–2028 restent à revérifier sur la page officielle du NYSE.

## Prochaine action

Étape 3 : Binance USDⓈ-M et ratio long/short séparé, disposition modulable et sauvegardée, PWA installable et mode hors ligne.
