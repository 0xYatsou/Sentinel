# SENTINEL

_Market Intelligence Terminal_

Application web personnelle de surveillance des marchés : sessions, BTC, ETH, HYPE et SOL, événements macro et croisements EMA 9/26. Données publiques uniquement ; aucun ordre, aucun wallet, aucune clé de trading. Budget de fonctionnement : 0 €/mois.

## Prérequis (Windows)

- [Node.js 24 LTS](https://nodejs.org/) (recommandé) ou Node.js 22.19 et plus. Les versions impaires (23, 25) ne sont pas prises en charge : Wrangler en dépend.
- Git pour Windows

Vérifiez dans PowerShell :

```powershell
node -v
npm -v
git --version
```

Si `node -v` affiche une version trop ancienne ou impaire (par exemple v23.0.0), installez Node 24 LTS puis rouvrez PowerShell :

```powershell
winget install OpenJS.NodeJS.LTS
```

## Démarrer en local

```powershell
git clone https://github.com/0xYatsou/sentinel.git
cd sentinel
npm install
npm run dev
```

Les versions récentes de npm bloquent par défaut les scripts d'installation des dépendances. `package.json` autorise uniquement ceux d'`esbuild` (compilateur de Vite) et de `workerd` (moteur local de Cloudflare), indispensables au démarrage.

Ouvrez ensuite <http://127.0.0.1:5173>. La commande lance l'interface (Vite, port 5173) et le service local (Worker Cloudflare simulé, port 8787), tous deux limités à la boucle locale. Aucun compte cloud n'est nécessaire. Arrêtez avec `Ctrl+C`.

## Vérifier le projet

```powershell
npm run typecheck   # typage TypeScript strict
npm run lint        # ESLint
npm test            # tests automatisés (Vitest)
npm run build       # build de l'interface et du Worker (sans déploiement)
npm run check       # les quatre à la suite
```

## Organisation

| Dossier             | Rôle                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `apps/web`          | Interface React + TypeScript + Tailwind (future PWA)                                      |
| `apps/worker`       | Cloudflare Worker (Hono) : API privée, proxy des sources, surveillance planifiée          |
| `packages/adapters` | Adaptateurs d'exchanges (Hyperliquid) : REST, WebSocket, schémas Zod                      |
| `packages/core`     | Moteur métier partagé : EMA, croisements, identité, et bientôt sessions, règles, briefing |
| `docs/`             | Architecture et décisions                                                                 |

Suivi d'avancement : [PROGRESSION.md](PROGRESSION.md). Sources de données testées : [SOURCES.md](SOURCES.md).

## Utilisation

- **Actif** : bandeau de cotations sous l'en-tête.
- **Exchange, type de marché, intervalle** : sélecteurs au-dessus du graphique (Hyperliquid par défaut, Binance en second, puis Bybit, OKX et Bitget). La sélection est mémorisée.
- **Disposition** : bouton « Disposition » dans l'en-tête pour déplacer, changer de place, redimensionner ou masquer les cartes ; « Réinitialiser » revient à l'agencement d'origine. Sauvegarde automatique dans le navigateur.
- **Alertes** : cloche de l'en-tête ou onglet « Alertes ». « Nouvelle règle » en crée une ; « Activer le son » et « Activer les notifications » sont à cliquer une fois. Les règles Hyperliquid, Bourses et macro sont surveillées par le service tant que `npm run dev` tourne, même fenêtre fermée ; les autres demandent une fenêtre ouverte.
- **Plein écran** : bouton « Plein écran » (ordinateur).
- **Application installable (PWA)** : en local, Chrome ou Edge proposent « Installer SENTINEL » dans la barre d'adresse après `npm run build` puis `npm run preview -w @sentinel/web` (http://127.0.0.1:4173). Sur iPhone, l'installation (« Partager » puis « Sur l'écran d'accueil ») demande une adresse HTTPS : elle sera possible après la mise en ligne de l'étape 7.
- **Hors ligne** : l'interface reste disponible et l'en-tête l'indique ; les prix ne sont jamais mis en cache.

## Secrets

Aucun secret n'est nécessaire pour l'instant. Plus tard, copiez `apps/worker/.dev.vars.example` en `apps/worker/.dev.vars` (ignoré par Git) :

```powershell
Copy-Item apps/worker/.dev.vars.example apps/worker/.dev.vars
```

Ne collez jamais un jeton dans une conversation, une capture d'écran ou une URL.

## Mentions

Les graphiques utiliseront [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (licence Apache 2.0), avec l'attribution affichée dans l'application. SENTINEL ne fournit aucun conseil en investissement.

## Mettre à jour après une nouvelle étape

Dans le terminal, depuis le dossier du projet :

```powershell
npm run maj
npm run dev
```

`npm run maj` récupère la dernière version depuis GitHub puis installe les dépendances. Il s'arrête sans rien casser si vous avez des modifications locales non enregistrées.
