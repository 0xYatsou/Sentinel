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

## Prochaine action

Étape 2 : parcours BTC perpétuel Hyperliquid (graphique réel, volume, EMA 9/26, funding, OI, dernière clôture, compte à rebours NYSE), après test réel de l'API Hyperliquid consigné dans SOURCES.md.
