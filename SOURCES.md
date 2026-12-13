# Sources de données

Une source n'est déclarée « opérationnelle » qu'après une réponse réelle obtenue et vérifiée. Dates au format JJ/MM/AAAA.

| Source                          | URL                                                                              | Date du test               | Statut            | Limites connues                                             | Repli                    |
| ------------------------------- | -------------------------------------------------------------------------------- | -------------------------- | ----------------- | ----------------------------------------------------------- | ------------------------ |
| Hyperliquid Info + WebSocket    | https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint | —                          | Non testée        | 5 000 dernières bougies par intervalle                      | Binance USDⓈ-M           |
| Binance USDⓈ-M                  | https://developers.binance.com/                                                  | —                          | Non testée        | Réponse 451 depuis une IP américaine                        | Hyperliquid              |
| NYSE horaires et jours fériés   | https://www.nyse.com/markets/hours-calendars                                     | —                          | Non testée        | Fichier versionné, mise à jour annuelle                     | —                        |
| Réserve fédérale (RSS)          | https://www.federalreserve.gov/feeds/feeds.htm                                   | —                          | Non testée        | —                                                           | —                        |
| FRED (WTI, Brent, séries macro) | https://fred.stlouisfed.org/series/DCOILWTICO                                    | —                          | Non testée        | Clé gratuite, séries journalières                           | —                        |
| gold-api.com                    | https://gold-api.com/                                                            | —                          | Non testée        | Conditions à relire                                         | FRED                     |
| Telegram Bot API                | https://core.telegram.org/bots/api                                               | —                          | Non testée        | Jeton côté serveur uniquement                               | Notifications navigateur |
| Cloudflare Workers (quotas)     | https://developers.cloudflare.com/workers/platform/limits/                       | 13/12/2026 (documentation) | Documentation lue | 100 000 requêtes/jour, 10 ms CPU par cron, 50 sous-requêtes | Cadence réduite          |
| Cloudflare D1 (quotas)          | https://developers.cloudflare.com/d1/platform/pricing/                           | 13/12/2026 (documentation) | Documentation lue | 5 M lectures, 100 000 écritures/jour, 5 Go                  | Purge des historiques    |
