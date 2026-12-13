# Sources de données

Une source n'est déclarée « opérationnelle » qu'après une réponse réelle obtenue et vérifiée. Dates au format JJ/MM/AAAA.

| Source | URL | Date du test | Statut | Limites connues | Repli |
| --- | --- | --- | --- | --- | --- |
| Hyperliquid Info (REST) | https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint | 13/12/2026 | Opérationnelle : `candleSnapshot`, `metaAndAssetCtxs`, `fundingHistory`, `predictedFundings` ; 1 201 bougies 1 h en un appel ; BTC, ETH, SOL, HYPE présents | 5 000 dernières bougies par intervalle ; prix en USDC ; funding horaire. Le `nextFundingTime` de `predictedFundings` peut être déjà passé : SENTINEL calcule l'heure pleine suivante | Binance USDⓈ-M |
| Hyperliquid WebSocket | wss://api.hyperliquid.xyz/ws | 13/12/2026 | Opérationnelle : `candle` et `activeAssetCtx` reçus en moins d'une seconde | Ping applicatif toutes les 30 s ; reconnexion progressive 1 → 30 s | Rechargement REST |
| Binance USDⓈ-M (REST) | https://developers.binance.com/ | 13/12/2026 | Opérationnelle depuis la France : `exchangeInfo` (BTC, ETH, SOL, HYPE en USDT, actifs), `klines` (1 500 bougies), `premiumIndex`, `openInterest`, `ticker/24hr`, `fundingRate`, `fundingInfo` ; CORS ouvert | **451 depuis une IP américaine** (constaté depuis l'environnement de développement) ; funding 8 h par défaut, 4 h pour HYPE ; `lastFundingRate` = taux estimé de la prochaine échéance | Hyperliquid |
| Binance ratios long/short | https://developers.binance.com/docs/derivatives/usds-margined-futures/market-data/rest-api/Long-Short-Ratio | 13/12/2026 | Opérationnelle depuis la France : comptes (tous), meilleurs traders (comptes et positions) | Statistiques par période (5m à 1d), Binance uniquement, jamais extrapolées au marché | Carte masquable |
| Binance WebSocket | wss://fstream.binance.com/market/stream | 13/12/2026 | Opérationnelle : flux « en direct » confirmé par l'utilisateur depuis la France | Nouvelle route `/market` (l'ancienne URL est retirée depuis le 23/04/2026) ; bloquée depuis une IP américaine ; OI et 24 h rafraîchis par REST toutes les 30 s | Reconnexion progressive |
| NYSE horaires et jours fériés | https://www.nyse.com/markets/hours-calendars | 13/12/2026 | Intégré : jours fériés 2026–2028 et séances écourtées dans `packages/core/src/nyse.ts` | Mise à jour annuelle manuelle ; séances écourtées 2027–2028 à revérifier ; l'interface signale toute date hors couverture | — |
| Réserve fédérale (RSS) | https://www.federalreserve.gov/feeds/feeds.htm | — | Non testée | — | — |
| FRED (WTI, Brent, séries macro) | https://fred.stlouisfed.org/series/DCOILWTICO | — | Non testée | Clé gratuite, séries journalières | — |
| gold-api.com | https://gold-api.com/ | — | Non testée | Conditions à relire | FRED |
| Telegram Bot API | https://core.telegram.org/bots/api | — | Non testée | Jeton côté serveur uniquement | Notifications navigateur |
| Cloudflare Workers (quotas) | https://developers.cloudflare.com/workers/platform/limits/ | 13/12/2026 (documentation) | Documentation lue | 100 000 requêtes/jour, 10 ms CPU par cron, 50 sous-requêtes | Cadence réduite |
| Cloudflare D1 (quotas) | https://developers.cloudflare.com/d1/platform/pricing/ | 13/12/2026 (documentation) | Documentation lue | 5 M lectures, 100 000 écritures/jour, 5 Go | Purge des historiques |
