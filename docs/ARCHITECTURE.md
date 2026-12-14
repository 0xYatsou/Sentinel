# Architecture

Le document d'architecture validé le 13/12/2026 décrit la pile, les sources, l'hébergement à 0 €, la sécurité et le plan en 8 étapes. En résumé :

- **Navigateur (PWA)** : React, TypeScript strict, Vite, Tailwind, Lightweight Charts. Lit directement les API publiques des exchanges (REST + WebSocket).
- **Cloudflare Worker (Hono)** : API privée derrière Cloudflare Access, proxy des sources sans CORS ou à clé, règles surveillées à distance (Cron chaque minute), briefing 09 h 30 New York, Telegram. Données dans D1.
- **`packages/core`** : moteur métier pur partagé, pour que graphique, scanner et notifications utilisent exactement le même calcul.

Décisions :

- Surveillance serveur limitée à Hyperliquid au départ : Binance Futures refuse les IP américaines, où le cron Cloudflare peut s'exécuter. À tester sans contournement à l'étape 7.
- Indices boursiers en séries journalières FRED étiquetées, faute de source officielle gratuite en direct.
- Consensus macro non affiché (aucune source officielle gratuite).
- Alertes : le moteur (`alertEngine.ts`) reçoit les données et l'heure en paramètres et rend un état à conserver. Le navigateur et le Worker l'appellent à l'identique ; `alertWatch.ts` décide qui surveille quelle règle.
- Le service fait foi pour les règles, les réglages communs et l'historique. Chaque document porte un numéro de version ; une écriture partie d'une version ancienne est refusée, puis fusionnée sur l'appareil.
- L'API est fermée par défaut : seul cet ordinateur est servi tant que Cloudflare Access n'est pas vérifié par le Worker.
