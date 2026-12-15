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
- Séances écourtées 2027–2028 : revérifiées sur la page officielle du NYSE avec le lot 3.

## Étape 3 — Binance, disposition modulable, PWA (terminée le 13/12/2026)

Fait :

- Adaptateur Binance USDⓈ-M (REST + WebSocket sur la nouvelle route `/market`), validé par Zod ; vérification des instruments ; période de funding par contrat (`fundingInfo`) ; message explicite en cas de blocage géographique ou réseau.
- Interface commune `MarketSource` : graphique, dérivés et flux fonctionnent à l'identique sur Hyperliquid (USDC) et Binance (USDT), sans jamais mélanger les devises. Socket de reconnexion partagé.
- Sélecteur d'exchange ; sélection mémorisée.
- Carte « Ratio long/short · Binance USDⓈ-M » séparée : comptes (tous), meilleurs traders (comptes) et meilleurs traders (positions), période et heure de publication, mention « ne représente pas l'ensemble du marché », et avertissement « comparaison séparée » quand le graphique est sur Hyperliquid.
- Carte dérivés générique : équivalent 8 h affiché seulement si la période native diffère de 8 h ; précision accrue pour les très petits taux.
- Disposition : déplacer, changer de colonne, redimensionner (hauteur du graphique, largeur des cartes), masquer, réafficher, réinitialiser ; sauvegarde locale validée au chargement.
- Plein écran (ordinateur). PWA : manifeste « SENTINEL | Market Intelligence Terminal » / « SENTINEL », icônes radar 192, 512, maskable et Apple, service worker qui ne met en cache que l'interface (jamais les prix). Marges de sécurité iPhone (encoche).

Tests réellement exécutés :

- `npm run check` : typage, lint, 58 tests (dont 11 Binance sur réponses réelles, disposition, formats), build avec génération du service worker.
- API Binance interrogées depuis le navigateur de l'utilisateur en France (REST et ratios) : réponses valides, CORS ouvert.
- Depuis l'environnement de développement (États-Unis) : Binance répond 451 ; l'interface affiche « Binance injoignable (réseau, bloqueur ou restriction géographique) » sans bloquer les autres cartes.
- Navigateur : mode Disposition (masquer, agrandir, sauvegarde après rechargement, réinitialisation), Hyperliquid en direct, aucun débordement à 390, 1440 et 1920 px. Rendu de la vue Binance vérifié avec les réponses réelles enregistrées.
- Icône radar contrôlée à 16 px.

Limites connues :

- Flux WebSocket Binance non testé en conditions réelles (bloqué ici) : à confirmer sur le PC de l'utilisateur ; les données OI et 24 h sont de toute façon rafraîchies par REST toutes les 30 s.
- `npm audit` signale 4 vulnérabilités modérées dans `glob`/`minimatch`, dépendances de `workbox-build` utilisées seulement pendant le build (aucun impact dans l'application).
- Installation PWA sur iPhone possible seulement après la mise en ligne HTTPS (étape 7).

## Étape 4 : scanner EMA 9/26 multi-unités de temps (terminée)

- Moteur pur dans `packages/core/src/scanner.ts` : état haussier/baissier de l'EMA 9 face à l'EMA 26 et ancienneté du dernier croisement, calculés sur bougies clôturées seulement (préchauffe de 260 bougies). Tests unitaires dédiés.
- Carte « Scanner » (toujours sur Hyperliquid, quelle que soit la source du graphique) : lignes = actifs Hyperliquid, colonnes = 5 min, 15 min, 1 h, 4 h, 1 j, plus une colonne Alignement. Les croisements de moins de 3 bougies sont mis en avant ; l'infobulle donne l'heure du croisement.
- Rafraîchissement toutes les 5 minutes, 4 requêtes en parallèle au plus, données réelles uniquement.
- Vérifié dans le navigateur avec Hyperliquid en direct (390 px et 1440 px, aucun débordement, aucune erreur). `npm run check` passe (63 tests).

## Étape 5 : Bybit, OKX et Bitget (terminée)

- Trois adaptateurs indépendants dans `packages/adapters` (perpétuels USDT : BTC, ETH, SOL, HYPE), avec schémas Zod, vérification des instruments et erreurs explicites en français. Module commun `http.ts` (requêtes, nombres en chaîne, limitation de cadence des tickers).
- OKX et Bitget vérifiés en direct dans le navigateur : graphique, EMA, carte Dérivés (mark, indice, funding et sa période, OI, funding réalisé) et flux « en direct ». Tests sur des réponses réelles enregistrées.
- Bybit refuse l'environnement de développement (adresse américaine) : adaptateur écrit d'après la documentation v5, testé sur ses formats, validé en direct par l'utilisateur depuis la France.
- Sélecteur d'exchange en liste déroulante (5 plateformes). Bougies journalières alignées sur 0 h UTC partout. CSP de production élargie aux six hôtes.
- Le scanner reste sur Hyperliquid seulement (choix de l'utilisateur).

## Ratio long/short multi-sources

- La carte « Ratio long/short » a sa propre liste de sources : Binance, Bybit, OKX, Bitget (Hyperliquid n'en publie pas). Le choix est mémorisé ; un bandeau signale quand la source diffère de celle du graphique.
- Module `packages/adapters/src/ratios.ts` : Binance et OKX (tous les comptes, meilleurs traders ou traders d'élite en comptes et en positions), Bybit (détenteurs, par compte), Bitget (comptes). Chaque ligne garde la définition publiée par la plateforme.
- OKX n'envoie pas d'en-têtes CORS sur ces statistiques : relais en lecture seule dans le Worker (`/api/okx/ratios/:stat`), liste blanche de 3 statistiques, paramètres validés, testé.

## Mise à jour générale (revues par skills)

- Accessibilité (audit axe-core WCAG 2.1 AA à 1440 et 390 px) : ajout du titre principal `h1`, tableau du scanner accessible au clavier sur mobile. Plus aucune violation détectée ; focus visible sur toutes les commandes.
- Worker (bonnes pratiques Cloudflare) : date de compatibilité au 13/12/2026, traces activées, relais OKX transmis en flux sans tampon, journaux d'erreur en JSON structuré.
- Sécurité : aucune injection HTML, liens externes en `noopener`, aucun secret suivi par Git, `npm audit --omit=dev` sans vulnérabilité. Le relais OKX n'accepte que 3 statistiques et des paramètres validés.

## Indicateurs EMA 50/200, VWAP, RSI, Stoch RSI

- Calculs purs dans `packages/core/src/indicators.ts`, testés : RSI de Wilder (vérifié sur la série de référence publiée par StockCharts, écart < 0,1 point dû à leurs arrondis), SMA, Stoch RSI (14, 14, 3, 3), VWAP de séance.
- Conventions : VWAP ancré chaque jour à 00:00 UTC, prix typique (H + B + C) / 3, volume de la plateforme affichée (ce n'est pas un VWAP global) ; désactivé en 1d. EMA 50 et 200 affichées seulement après 4 × leur période (écart résiduel dû à la graine < 0,25 %).
- Le graphique charge désormais 1 000 bougies (préchauffage de l'EMA 200). OKX : 4 requêtes paginées.
- Boutons d'activation au-dessus du graphique, choix mémorisé (`sentinel.indicators.v1`). RSI et Stoch RSI dans des panneaux séparés avec niveaux 70/30 et 80/20 ; le graphique s'agrandit quand un panneau est ouvert.
- Vérifié à 390 et 1440 px : aucun débordement, aucune erreur.

## Marchés spot

- Sélecteur Perpétuel / Spot au-dessus du graphique, mémorisé avec l'exchange, l'actif et l'intervalle. Un actif absent du marché choisi revient à BTC.
- `MarketSource` a maintenant un `kind` et un bloc `derivatives` (null en spot) : la carte Dérivés indique qu'il n'y a ni funding ni OI en spot.
- Hyperliquid spot : paires UBTC, UETH, USOL (jetons « Unit ») et HYPE contre USDC, vérifiées dans `spotMeta` (@142, @151, @156, @107).
- OKX (BTC-USDT…) et Bitget (BTCUSDT, granularités « 5min », « 1Dutc ») vérifiés en direct. Bybit spot (catégorie `spot`) et Binance spot (`api.binance.com`, BTC, ETH, SOL) écrits d'après la documentation et confirmés par l'utilisateur depuis la France.
- Vérifié à 390 et 1440 px : flux « en direct », aucun débordement, aucune erreur.

## Superpositions de niveaux

- Calcul pur dans `packages/core/src/levels.ts`, testé : Daily, Weekly et Monthly Open, haut et bas de la veille, de la semaine précédente et du mois précédent.
- Conventions : jour 00:00 UTC, semaine du lundi 00:00 UTC, mois du 1er 00:00 UTC. Calcul sur les bougies 1d de la plateforme affichée (100 jours chargés). Un niveau dont la période n'est pas couverte en entier n'est jamais estimé : il n'est pas affiché.
- Quatre boutons à côté des indicateurs (Opens D/W/M, Veille H/B, Sem. préc. H/B, Mois préc. H/B), choix mémorisé. Aucune requête supplémentaire tant qu'aucun groupe n'est actif. Les lignes n'apparaissent que si leur prix est dans la zone visible (l'échelle ne s'élargit pas pour elles).
- Hauts et bas par session et Killzones : voir « Fin du lot 2 ».

## Dessins persistants : ligne, horizontale, rectangle

- Moteur pur dans `packages/core/src/drawings.ts`, testé : ancrage heure (UTC) et prix, conversion heure ↔ position (bougies manquantes et zone future comprises), déplacement, détection du pointeur, validation de la sauvegarde.
- Affichage par une primitive Lightweight Charts (`DrawingsPrimitive.ts`), gestes dans `drawingPointer.ts`. Création en deux clics ou en glissant ; déplacement du dessin ou de ses poignées ; Suppr efface, Échap annule. Au doigt, il faut d'abord toucher un dessin pour le sélectionner avant de le déplacer. Un rectangle se saisit par ses bords : le graphique reste déplaçable à l'intérieur.
- Les points sont calés sur l'heure d'ouverture de la bougie la plus proche ; le prix est libre (pas d'aimantation sur les hauts et bas).
- Sauvegarde dans le navigateur (`sentinel.drawings.v1`) par marché (exchange, perpétuel ou spot, actif), commune à tous les intervalles : les prix USDC et USDT ne sont jamais mélangés. Pas encore de synchronisation entre PC et iPhone.
- Vérifié dans Chrome avec Hyperliquid en direct, souris à 1440 px et tactile émulé à 390 px : création, déplacement, suppression, rechargement, changement d'intervalle et de marché ; aucun débordement à 390, 1440 et 1920 px, aucune erreur console. Non testé sur un iPhone réel (Safari).

## Dessins : Fibonacci, mesure, risque/rendement

- Mêmes gestes et même sauvegarde que les autres dessins ; calculs purs et testés dans `packages/core/src/drawings.ts`, tracé dans `drawingRender.ts`.
- Fibonacci : retracements 0, 0,236, 0,382, 0,5, 0,618, 0,786 et 1, avec 1 au premier point et 0 au second. Les étiquettes trop serrées sont omises, pas les lignes.
- Mesure : écart en devise de cotation, en % du prix de départ, en bougies de l'intervalle affiché et en durée.
- Risque/rendement : entrée puis stop ; long ou short selon la position du stop ; objectif proposé à 2 fois le risque, réglable ensuite. Le stop et l'objectif ne peuvent pas passer du même côté de l'entrée. Rapport R/R brut, hors frais et funding ; simple outil visuel, aucun ordre ni taille de position.
- Vérifié dans Chrome avec Hyperliquid en direct, à la souris (1440 px) et en tactile émulé (390 px), sans débordement à 390, 1440 et 1920 px ni erreur console. Non testé sur un iPhone réel (Safari).
- Conforme au lot 2 du cahier des charges (`PROMPT-TRADING.md`, ajouté au dépôt ensuite) : lignes, rectangles, Fibonacci, mesure et risque/rendement, persistants par instrument.

## Lot 3 : sessions mondiales

- Moteur pur dans `packages/core/src/sessions.ts`, testé : Sydney (ASX), Tokyo (TSE, pause de midi), Londres (LSE), New York (NYSE) ; fuseaux IANA, fériés, séances écourtées, prochain changement. Hors du calendrier officiel, l'état est « Non couvert », jamais deviné.
- Carte « Sessions » (remplace la carte NYSE, même place dans les dispositions sauvegardées) : compte à rebours du NYSE, heure et état de chaque place, prochain changement en heure locale, frise de 24 h (3 h passées, 21 h à venir).
- Trois notions séparées : séance officielle des Bourses, plage de trading conventionnelle (usage du marché des changes, non officielle : 9 h – 18 h à Tokyo, 8 h – 17 h ailleurs) et marché crypto continu.
- Limites : calendriers ASX et TSE valables jusqu'à fin 2027, LSE et NYSE jusqu'à fin 2028. La page de JPX refuse l'accès automatisé : calendrier de Tokyo établi d'après sa règle de fermeture et la liste officielle des fériés japonais, à comparer une fois avec la page dans un navigateur.
- Vérifié dans Chrome à 390, 1440 et 1920 px, à la date réelle et à deux dates simulées (pause de Tokyo, 24 décembre) : aucun débordement, aucune erreur.
- Accessibilité des dessins et de la carte Sessions (revue WCAG 2.1 AA : clavier, contrastes, noms accessibles, zoom 200 %) : création, sélection, déplacement et suppression des dessins ajoutés au clavier, contraste des plages conventionnelles relevé, heure de chaque place annoncée. Non passés : audit automatique axe-core et lecteur d'écran réel (NVDA, VoiceOver).

## Lot 3 : calendrier macro

- Carte « Prochain événement » : compte à rebours, heure locale, source et lien officiel, cinq événements suivants, filtre « Fort impact / Tout » mémorisé. Couvre CPI, PPI, emploi (NFP et chômage), PCE, PIB, décisions, conférences de presse et minutes du FOMC, discours et auditions de la Fed.
- En direct par le Worker (`/api/macro/calendar`, deux adresses fixes, cache de 30 min) : BEA (iCalendar) et Réserve fédérale (JSON). Analyse et validation Zod dans `packages/adapters/src/macro.ts`.
- Intégrés dans `packages/core/src/macro.ts` : calendrier BLS jusqu'à fin 2027 et réunions 2027 du FOMC (provisoires selon la Fed, heure habituelle de 14 h). La version en direct l'emporte dès qu'elle existe.
- Service ou source en panne : les dates intégrées restent affichées, avec un avertissement. Un événement sans heure précise est écarté, jamais deviné.
- Limites : États-Unis seulement ; niveau d'impact attribué par SENTINEL ; ni consensus (aucune source officielle gratuite), ni valeurs précédentes et résultats (possibles ensuite avec une clé FRED gratuite) ; inscriptions hebdomadaires au chômage absentes.
- Vérifié avec les sources réelles et dans Chrome à 390, 1440 et 1920 px, service disponible puis bloqué. Revue de sécurité : aucune vulnérabilité relevée. Non testé depuis Cloudflare en production.

## Lot 3 : carte « Marchés »

- Cotations récentes (toutes les minutes) : or XAU/USD, capitalisation crypto, dominance BTC et USDT, sentiment crypto. Chaque valeur porte sa devise et son heure.
- Séries journalières officielles FRED : WTI, Brent, Nasdaq 100, S&P 500, VIX, taux US 2 et 10 ans, indice large du dollar, EUR/USD, USD/JPY. Date de la valeur toujours affichée, jamais présentée comme du temps réel.
- Calendrier macro : dernière valeur publiée sous chaque événement (CPI, PPI, emploi, PCE, PIB, fourchette de la Fed). Un mois manquant donne une variation absente, jamais estimée.
- Clé FRED lue par le Worker seulement (`apps/worker/.dev.vars`) ; un test vérifie qu'elle n'apparaît ni dans les réponses ni dans les journaux.
- Limites des sources : des rechargements répétés ont provoqué des refus (429 CoinGecko, 403 FRED). Corrigé par une mémoire par source, une pause de 5 min après un refus et des lots de 4 requêtes. Pendant une panne, la dernière valeur connue reste affichée avec sa date et un avertissement.
- Limites : DXY (ICE) non disponible gratuitement, remplacé par l'indice large de la Fed, nommé comme tel ; or sans variation ni place d'origine publiée. Non testé depuis Cloudflare en production.

### Graphique de chaque indicateur

- Chaque tuile ouvre une fenêtre intégrée (panneau bas sur mobile) : courbe, valeur qui suit le curseur, plus bas et plus haut, périodes 1 mois, 3 mois, 1 an et tout (5 ans au plus). Fermeture par Échap, la croix ou un clic à côté ; focus rendu à la tuile ; animations coupées si le système le demande.
- Route `/api/markets/history/:id` à liste blanche stricte, appelée seulement à l'ouverture d'un graphique.
- Courbes de remplacement, nommées comme telles : PAXG sur Hyperliquid (USDC) pour l'or, dont l'historique exige une clé ; capitalisation du Bitcoin seul, l'historique global étant payant.
- Dominance BTC : aucun historique gratuit. Relevés réels gardés sur l'appareil (`sentinel.dominance.v1`), un toutes les 15 min au plus, pendant 90 jours ; la courbe commence donc vide.
- Vérifié dans Chrome avec les données réelles à 390, 1440 et 1920 px. Non testé sur un vrai iPhone ni avec un lecteur d'écran.

## Lot 3 : actualités officielles

- Carte « Actualités officielles » : titres, source, heure et lien original, recherche sans accents, dix thèmes, favoris gardés sur l'appareil. Par défaut, les avis de service des exchanges sont masqués (« Toutes les sources » les affiche).
- Seize flux lus par le Worker (`/api/news`, mémoire de 10 min) : Fed, BCE, Banque d'Angleterre, SEC, CFTC, BEA, Maison-Blanche, Commission européenne, ONU Info, EIA, Coinbase, Kraken, OKX, Bitget. Titres, dates et liens seulement.
- Un communiqué commun à plusieurs sources est regroupé ; deux avis proches d'une même source restent séparés.
- Contenu externe non fiable : texte sans HTML, liens HTTPS du domaine attendu seulement, entrées sans date écartées.
- **Presse absente par choix** : les conditions de CoinDesk, The Block, Cointelegraph, Decrypt, Al Jazeera et OilPrice interdisent ou restreignent la collecte automatique ; GDELT limite fortement les requêtes et n'a rien renvoyé. Tout le fil étant officiel, la séparation « confirmé / non confirmé » du cahier des charges n'a pas d'objet pour l'instant.
- Traduction par le modèle intégré à Chrome sur ordinateur, sans envoi de texte ; titre original toujours visible. Testée avec le vrai modèle. Chrome le télécharge au premier usage : 9 à 12 s dans les essais réussis, mais refus ou attente de plus de 25 s dans d’autres (profils neufs) ; la carte l’indique et permet de réessayer ; traduction automatique parfois maladroite. Absente sur iPhone.
- Non testé : réponse des sources depuis Cloudflare, temps de calcul du Worker en production.

## Lot 3 : briefing de 9 h 30 à New York

- Carte « Briefing » : évolution depuis la dernière clôture de New York (BTC, ETH, SOL, HYPE), Daily Open, EMA 9/26, funding, Open Interest, ratio long/short, or, pétrole, indices, taux, événements et publications d'institutions. Données manquantes ou anciennes nommées, sources listées.
- Moteur de phrases fixes dans `packages/core/src/briefing.ts`, sans IA. Mêmes calculs que le graphique et le scanner.
- Automatique les jours d'ouverture du NYSE, une seule fois par date de séance, même avec deux onglets. Produit plus de 5 min après 9 h 30, il est marqué « Rattrapage » et horodaté ; rien après la clôture ni les jours fériés.
- Bouton « Générer » à tout moment : archivé à part, il ne remplace pas le briefing automatique. Archive de 60 briefings sur l'appareil (`sentinel.briefings.v1`).
- **Limite** : tant que SENTINEL n'est pas déployé, c'est le navigateur qui le produit ; la page doit être ouverte pendant la séance et chaque appareil a sa propre archive. Open Interest et or sont comparés au briefing automatique précédent, donc sans variation la première fois.
- Vérifié dans Chrome avec les données réelles à 390, 1440 et 1920 px ; ouverture, rattrapage, double page, clôture et jour férié vérifiés avec une horloge simulée. Non testé : une vraie ouverture (première le 14/12/2026), iPhone, lecteur d'écran, Telegram (non configuré, aucun envoi codé).

## Fin du lot 2 : zones horaires, funding et Open Interest

- « Sessions H/B » : haut et bas de la dernière plage conventionnelle de Sydney, Tokyo, Londres et New York (en cours ou terminée), sur les bougies de 15 min de la plateforme affichée, recalculés chaque minute. Une plage aux bougies incomplètes est signalée et non tracée. Le jour est ajouté quand la plage n'est pas du jour.
- « Killzones » : Asie, Londres, New York et clôture de Londres, en bandes derrière les bougies, jusqu'aux bougies de 1 h. Heures de New York réglables, heure d'été suivie, aucune zone le week-end. Ce sont des usages de traders, sans définition officielle. Réglages gardés sur l'appareil (`sentinel.zones.v1`).
- Carte Dérivés, « Historique du funding » : taux réalisés sur 7 ou 30 jours, cumul, moyenne ramenée à 8 h, extrêmes, part des paiements par les longs. Cinq plateformes.
- Carte Dérivés, « Prix et Open Interest » : variations en %, relevés associés à la même heure sur la même plateforme, couverture affichée. Binance, Bybit et OKX seulement ; pour Hyperliquid et Bitget, une autre plateforme est proposée avec un avertissement.
- **Erreur corrigée** : l'Open Interest de Bybit était affiché en double, car Bybit compte les deux côtés de chaque contrat.
- Vérifié dans Chrome avec les cinq plateformes réelles, à 390, 1440 et 1920 px. Non testé : iPhone réel, lecteur d'écran, relais depuis Cloudflare, plage en cours affichée un jour de semaine (testée seulement par les calculs).

## Refonte visuelle

- Bandeau de cotations sous l'en-tête : prix mark Hyperliquid de BTC, ETH, SOL et HYPE (USDC, variation sur 24 h), or, S&P 500, Nasdaq 100, VIX, taux à 10 ans et WTI, avec leur date. Un clic sur une crypto change l'actif du graphique ; il remplace l'ancien sélecteur d'actif. Prix non rafraîchi depuis une minute : signalé.
- Sessions : cadran de 24 heures à l'heure locale. L'aiguille marque maintenant, un anneau par place, compte à rebours du NYSE au centre. Les couleurs des places sont les mêmes que celles des Killzones et des hauts et bas.
- Graphique : prix mis en avant, trois menus (Indicateurs, Niveaux, Dessiner) à la place de deux rangées de boutons. Les actions sur les dessins n'apparaissent que s'il y en a.
- Panneau à onglets (cahier des charges) : scanner, actualités, calendrier, briefing. « Prochain événement » garde le compte à rebours et les suivants ; la liste complète est dans l'onglet Calendrier.
- Trois emplacements de cartes : gauche, droite, pleine largeur. Une ancienne disposition est convertie : cartes masquées et tailles gardées, ordre remis à zéro. Le scanner, les actualités et le briefing ne se masquent plus séparément.
- Police Archivo (licence OFL), servie par l'application (90 Ko), sans appel externe. Textes de 11 px passés à 12 px. Notes de méthode repliées sous « Sources et méthode » ; sources et avertissements restent visibles.
- Mobile : graphique en premier, en-tête sur une ligne. L'heure et l'état du service y sont masqués (l'état du flux est sous le prix, une panne est signalée dans les cartes), bouton Disposition en bas de page.
- Hauteur de page : 3 682 à 2 197 px sur PC (1440), 7 696 à 4 220 px sur mobile (390).
- **Erreur corrigée** : en développement, ouvrir « Disposition » avec un indicateur actif vidait toute la page.
- Vérifié dans Chrome, données réelles : 360, 390, 768, 1024, 1440 et 1920 px sans débordement, menus et onglets au clavier, dessins à la souris et au clavier, zones, dérivés sur cinq plateformes, indicateurs, actualités, briefing. Non testé : iPhone réel et Safari, lecteur d'écran.

## Liquidations à la place du scanner

- Demandes de l'utilisateur : l'onglet « Scanner » est remplacé par « Liquidations » (longs, shorts et total sur 1 h, 12 h et 24 h glissantes), puis le chiffre doit être celui de tout le marché.
- Le calcul de tendance (`packages/core/src/scanner.ts`) reste : le briefing l'utilise.
- Source principale : CoinBoss, neuf plateformes, en USD, relevé chaque minute. Lignes BTC, ETH, SOL, HYPE, Autres et Total, puis détail par plateforme. HTX exclu, car compté deux fois. **Montants minimums**, écrit dans l'interface.
- Secours : sans réponse de CoinBoss, ou sans liquidation nouvelle depuis 10 minutes, OKX et Gate sont lus directement (quatre actifs, en USDT) et l'interface l'annonce. Sans aucune donnée, un tiret est affiché et jamais zéro.
- Vérifié dans une vraie fenêtre Chrome, de 360 à 1920 px, ainsi que CoinBoss coupé et toutes les sources coupées. Chrome sans fenêtre est refusé par CoinBoss (403) : les tests automatiques de cet onglet doivent ouvrir une fenêtre.
- Non testé : iPhone réel, journée de très forte volatilité, site déployé (CSP de production).

## Indicateurs et dessins de nouveau visibles (14/12/2026)

- Retour de l'utilisateur : rangés dans des menus par la refonte, les indicateurs et les dessins semblaient supprimés. Les outils de dessin forment une colonne d'icônes à gauche du graphique, une rangée sur mobile (`DrawingBar.tsx`). Essayés en boutons, les indicateurs sont revenus dans un menu à sa demande, comme « Niveaux », avec la légende des indicateurs actifs.
- Vérifié dans Chrome, données réelles : six dessins à la souris, pose au clavier, sélection, suppression, effacement, indicateurs, sans débordement de 360 à 1920 px. Non testé : iPhone réel, lecteur d'écran.

## Choix du marché (14/12/2026)

- Demande de l'utilisateur, capture d'Hyperliquid à l'appui : le titre du graphique (ou Ctrl + K) ouvre la liste de tous les perpétuels Hyperliquid, environ 370 : cryptos, actions, indices, matières premières. Recherche, catégories, colonnes triables (prix mark, 24 h, funding sur 8 h, volume, Open Interest), clavier.
- Étoile : favoris (20 au plus, `sentinel.favorites.v1`), affichés dans le bandeau du haut à la place des quatre cryptos fixes, qui restent les favoris de départ.
- Choisir un marché ouvre Hyperliquid en perpétuel. Les autres plateformes ont suivi (section suivante). Liquidations et briefing inchangés.
- Actions, indices et matières premières sont des contrats synthétiques d'opérateurs tiers (xyz, io, para), signalés dans la liste et sous le prix. Marchés réglés dans une autre devise que l'USDC écartés.
- Filtre et tri dans `packages/core/src/marketList.ts`, lecture dans `packages/adapters/src/hyperliquid/markets.ts`, interface dans `apps/web/src/features/picker`.
- Vérifié dans Chrome, données réelles, de 360 à 1920 px : recherche, tri, favoris, clavier, NVDA, kPEPE, DOGE, rechargement, API coupée. Non testé : iPhone réel, lecteur d'écran.

## Toutes les cryptos des cinq plateformes (14/12/2026)

- Demande de l'utilisateur. La liste des marchés a maintenant un choix de plateforme et de type (perpétuel ou spot). Relevé du 14/12/2026, perpétuels USDT puis paires spot : Binance 769 et 538, Bybit 842 et 380, OKX 552 et 483, Bitget 922 et 3 578 (dont 488 cryptos). Hyperliquid : environ 370 perpétuels, toujours quatre paires spot.
- Lecture dans `packages/adapters/src/marketList.ts`. Perpétuels en USDT seulement (ni USDC, ni contrats à terme). Les contrats sont gardés une heure, les prix relevés toutes les 20 s, fenêtre ouverte seulement.
- Particularités affichées sous la liste : Binance ne publie ni levier ni Open Interest groupé (colonne retirée) ; volume OKX et Open Interest OKX et Bitget estimés au dernier prix ; Bitget ne distingue pas actions, indices et métaux (« Autres »). En spot, ses actions tokenisées (« rNVDA ») sont classées dans « Actions ». Symboles en caractères chinois écartés. Affichage limité à 1 000 lignes, la recherche porte sur tout.
- Un favori désigne un marché précis : plateforme, type et actif (`marketRef.ts`). Le bandeau nomme la plateforme, sauf Hyperliquid, et un clic ouvre ce marché-là, au lieu de garder la plateforme affichée. Les anciens favoris restent valables.
- Changer de plateforme garde l'actif s'il y est coté, sinon revient à BTC (exemple : 1000PEPE de Binance absent d'OKX).
- Vérifié dans Chrome, données réelles, de 360 à 1920 px : LINK spot et XRP perpétuel sur les quatre plateformes, dérivés, favori OKX, actif absent, rechargement, Bybit coupé. Non testé : iPhone réel, lecteur d'écran, accès depuis un autre pays.

## Vue TradingView (14/12/2026)

- Demande de l'utilisateur : toutes les options de TradingView. Une bascule « Sentinel / TradingView » au-dessus du graphique ouvre le graphique complet de TradingView sur le même marché : outils de dessin, indicateurs, types de graphiques, intervalles, plages de dates, capture. EMA 9 et 26 posées d'avance.
- Solution retenue : le cadre public et gratuit de TradingView. Leur bibliothèque complète (Advanced Charts) est réservée aux sites publics et refusée pour un usage personnel.
- Chargé seulement à l'ouverture de la vue. Il reste en place pendant un aller-retour avec la vue Sentinel ; « Agrandir » l'étend à toute la fenêtre sans le recharger.
- Limites : indicateurs et dessins effacés au rechargement de la page ou au changement de marché (un compte TradingView gratuit, par le lien « ouvrir sur TradingView », permet de les garder). Ni scripts de la communauté ni alertes. Niveaux, Killzones et dessins de SENTINEL restent dans la vue Sentinel. Marchés d'opérateurs tiers d'Hyperliquid (xyz, io, para) absents : annoncé.
- Code : `tradingView.ts`, `TradingViewChart.tsx`, `useChartView.ts` ; `frame-src` ajouté à la CSP.
- Vérifié dans Chrome, données réelles, de 360 à 1920 px : cinq plateformes, dessin posé, recherche d'indicateur, agrandissement, rechargement, version de production en local. Non testé : iPhone réel, lecteur d'écran.

## Flux des ETF (14/12/2026)

- Demande de l'utilisateur : entrées et sorties des ETF BTC, ETH et HYPE, dans un onglet à côté des liquidations et du briefing. Onglet « Flux ETF » (« ETF » sur téléphone), chargé à sa première ouverture.
- Par actif : flux net de la dernière séance publiée, 30 séances en barres (survol, doigt ou flèches du clavier), sommes sur 5 et 20 séances, cumul depuis le lancement, principaux fonds. En USD.
- Source : CoinBoss, d'après Farside Investors. Farside et DefiLlama bloquent les programmes ; les autres API demandent une clé ou un abonnement.
- Recoupé avec la presse et SoSoValue : BTC -197,2 M le 11/12 et +571,3 M sur la semaine ; HYPE +1,3 M le 8/12 et -1,2 M le 10/12.
- Précautions : une séance annoncée à zéro sans confirmation d'un fonds n'est pas affichée (la source met « 0 » avant publication). Cumul HYPE non affiché : historique commencé le 23/06/2026, 38 séances absentes entre juillet et septembre. Retard et séances manquantes signalés.
- **Service instable le jour de l'essai** (réponses 503 ou sans fin, jusqu'à deux minutes pour tout obtenir). Dernier relevé gardé sur l'appareil (`sentinel.etf.v1`), réessais automatiques.
- Vérifié dans une vraie fenêtre Chrome, de 360 à 1920 px : survol, clavier, rechargement, panne avec et sans relevé. Non testé : iPhone réel, lecteur d'écran, site déployé.

## Design d'ensemble, deuxième passe (14/12/2026)

- Demande de l'utilisateur : améliorer le design global. Palette et police du cahier des charges inchangées.
- Graphique : prix agrandi, vue, intervalle, indicateurs et niveaux réunis sur une rangée au-dessus des bougies. Sélecteurs et listes déroulantes au même style.
- Dérivés : funding, Open Interest et volume en grand, le reste sur deux colonnes. La variation sur 24 h, déjà à côté du prix, n'est plus répétée.
- Prochain événement : date, nom et heure alignés, six rendez-vous ; la carte occupe toute la hauteur de la colonne.
- Marchés : deux blocs côte à côte et une courbe des 30 dernières valeurs (FRED, sentiment). Pas de courbe pour l'or, la capitalisation totale et la dominance : aucun historique gratuit de la même donnée.
- Téléphone et tablette : liquidations et ETF montrent les trois chiffres principaux, un seul détail ouvert à la fois (`ui/Columns.tsx`).
- Liquidations : si CoinBoss n'a rien renvoyé en 6 s, OKX et Gate s'affichent en attendant. Avant, une seule lecture lente laissait le panneau vide plus de 30 s.
- Vérifié dans Chrome à 360, 390, 768, 1024, 1280, 1440 et 1920 px, sans débordement ni erreur, mode Disposition compris. Non testé : iPhone réel, lecteur d'écran.

## Funding et Open Interest en onglets (14/12/2026)

- Demande de l'utilisateur : sortir ces deux graphiques de leurs fenêtres et les mettre à côté des liquidations. Le panneau compte sept onglets ; sur téléphone la rangée défile et l'onglet choisi se recentre.
- Les deux boutons de la carte Dérivés ouvrent maintenant l'onglet correspondant ; ils disparaissent si le panneau est masqué.
- Les onglets suivent la crypto et la plateforme du graphique et s'actualisent toutes les 5 min. Un onglet masqué ne télécharge rien. En cas d'échec, les relevés précédents restent affichés et l'échec est signalé. En spot, un message explique l'absence de données.
- Hyperliquid ne publie pas d'historique d'Open Interest : Binance, Bybit ou OKX, au choix, avec un avertissement.
- Vérifié dans Chrome de 360 à 1920 px : survol, 7 et 30 jours, changement de crypto, spot, clavier, rechargement, panne. Non testé : iPhone réel, lecteur d'écran.

## Ratio long/short en onglet (14/12/2026)

- Demande de l'utilisateur : la carte « Ratio long/short » rejoint le panneau à onglets, après Open Interest. Choix entre Binance, Bybit, OKX et Bitget ; les trois ratios côte à côte sur grand écran. Rien n'est demandé tant que l'onglet est masqué.
- La carte Dérivés occupe toute la largeur sous le graphique, avec un troisième raccourci vers cet onglet.
- Les dispositions enregistrées passent en version 3 : la carte retirée disparaît, les dérivés s'élargissent, l'ordre, les tailles et les cartes masquées sont gardés.
- Vérifié dans Chrome de 360 à 1920 px à partir d'une ancienne disposition. Non testé : iPhone réel, lecteur d'écran.

## Une seule surface (14/12/2026)

- Demande de l'utilisateur : page unifiée, plus douce et plus lisible, sans toucher aux fonctions.
- Les cartes ne flottent plus : elles forment une surface continue, séparée par des traits fins (`.surface`, `.cell` et `panel` dans `index.css`). Traits intérieurs plus légers que les séparations entre blocs.
- Textes secondaires de 12 à 13 px, texte courant de 14 à 14,4 px, marges intérieures égales partout.
- Un seul style de bouton secondaire (`btn`), champs de recherche et sélecteurs dans le même ton. Fondu court au changement d'onglet, coupé si les animations sont réduites.
- Vérifié dans Chrome de 360 à 1920 px, mode Disposition compris ; essais des fonctions rejoués. Non testé : iPhone réel, lecteur d'écran.

## Lot 4 : centre d'alertes dans le navigateur (14/12/2026)

- Onglet « Alertes » et cloche dans l'en-tête, avec le nombre d'alertes non lues. Règles, historique et réglages gardés dans ce navigateur (`sentinel.alerts.*.v1`).
- Douze conditions combinables en ET ou OU, quatre au plus par règle : croisement et alignement des EMA 9/26, prix, niveaux, volume, funding, Open Interest, ratio long/short, ouverture ou clôture de Bourse, annonce macro, actualité officielle, briefing. Trente règles au plus.
- Règles de départ : croisements 1 h et 4 h de BTC, ETH, SOL et HYPE, annonces à fort impact 15 min avant, briefing. Une règle en 5 min est proposée en priorité « Information », donc sans son ni notification.
- Une alerte part au passage de faux à vrai, ou une fois par événement. Jamais au premier contrôle, sauf événement à venir. Donnée absente ou périmée : condition bloquée, avec la raison. Après une interruption, l'alerte est signalée comme tardive.
- Quatre priorités, son et notification réglables, coupés au départ et activés par un clic. Pause de 1, 4 ou 24 h, plage silencieuse, répétition limitée, bouton de test. Le résultat de chaque envoi est gardé.
- Contrôle toutes les 30 s environ, dans un seul onglet à la fois. Une file par source : une plateforme muette ne retarde pas les autres de plus de 20 s.
- Open Interest : relevés horaires publiés par Binance, Bybit et OKX ; pour Hyperliquid et Bitget, relevés faits par l'application, donc disponibles après la durée choisie.
- Moteur : `packages/core/src/alerts.ts` et `alertEngine.ts`, sans réseau, réutilisable par le Worker. Interface : `apps/web/src/features/alerts`.
- **Erreurs corrigées pendant les essais** : surveillance jamais démarrée en développement (verrou gardé par le premier montage de React) ; en-tête sur deux lignes à cause de la cloche (reste sur deux lignes à 320 px).
- Vérifié dans Chrome, données réelles : les douze conditions, les cinq plateformes, spot compris ; règle créée et refusée, son, notification, rechargement sans doublon, pause, interruption, deux onglets, réseau coupé, Binance muet, de 320 à 1920 px sans débordement. Version de production en local : CSP, notification par le service worker. La transition a été provoquée en modifiant la mémoire de la règle, avec des prix réels.
- Non testé : croisement réel en direct, fenêtre masquée pendant des heures, iPhone réel, lecteur d'écran. Telegram et la surveillance sur serveur ne sont pas branchés.

## Finitions : intervalles et briefing (14/12/2026)

- Graphique en 1 min, 1 semaine et 1 mois, sur les cinq plateformes, perpétuel et spot. Semaine du lundi 00:00 UTC, mois du 1er 00:00 UTC, comme les niveaux. Libellés « 1sem » et « 1mois » : « 1m » et « 1M » se confondraient.
- Hyperliquid découpe ses semaines le jeudi et ses « mois » en blocs de 30 jours : ces bougies sont construites avec ses bougies d'un jour (`packages/core/src/calendarBars.ts`). Une première période incomplète n'est pas affichée. Résultat comparé aux quatre autres plateformes sur BTC : mêmes périodes, prix cohérents.
- Semaine et mois : tout l'historique reçu est affiché, les EMA commencent plus loin. VWAP et Killzones sans objet. Les ratios long/short utilisent la période publiée la plus proche, 5 min ou 1 jour.
- Bitget, contrats : semaines limitées à trois ans, demandées page par page (environ 5 s au premier affichage) ; un refus raccourcit l'historique sans y laisser de trou.
- Après une coupure, le graphique redemande toutes les bougies manquées, et non plus les 50 dernières.
- Les alertes restent de 5 min à 1 jour.
- Le briefing est produit aussi depuis la page « À propos ». Vérifié dans Chrome : rattrapage du 14/12 produit sans revenir au terminal.
- Vérifié dans Chrome, données réelles : les trois intervalles, de 320 à 1920 px sans débordement. Non testé : longue veille de l'ordinateur, iPhone réel.

## Lot 5, partie locale : base de données et surveillance par le service (14/12/2026)

- Base D1 (`apps/worker/migrations`) : règles, réglages et historique des alertes, plus la mémoire et les relevés de la surveillance. En local, elle est créée par `npm run dev` dans `apps/worker/.wrangler` ; aucun compte, rien en ligne.
- Surveillance par le service, une fois par minute (`apps/worker/src/watch`), avec le même moteur que le navigateur : règles Hyperliquid, ouvertures et clôtures de Bourse, annonces macro. En ligne, Cloudflare la déclenchera ; en local, `scripts/cron-local.mjs` s'en charge.
- Restent dans le navigateur : Binance, Bybit, OKX et Bitget (accès depuis Cloudflare à tester), ratio long/short, actualités et briefing. L'onglet Alertes indique qui surveille chaque règle.
- Une règle n'a qu'un surveillant à la fois. Service muet depuis environ deux à quatre minutes : le navigateur reprend ses règles, puis les rend au retour du service. Au changement de surveillant, un franchissement survenu dans l'intervalle peut être manqué.
- Synchronisation (`POST /api/sync`) toutes les 30 s : modifications faites sur deux appareils réunies règle par règle, lecture et effacement partagés. Volume, son et autorisation de notifier restent propres à chaque appareil. Les autres préférences (favoris, dessins, disposition) ne sont pas encore partagées.
- Sécurité : l'API refuse toute adresse autre que cet ordinateur, et toute page d'un autre site, tant que Cloudflare Access n'est pas en place. Contenu vérifié, taille bornée, requêtes SQL paramétrées. Aucun secret nouveau. **Revue de sécurité complète de cette partie pas encore faite.**
- Quotas gratuits : 10 ms de calcul et 50 requêtes par passage, 100 000 écritures D1 par jour. D'où deux gros relevés par passage au plus, et des bougies complétées au lieu d'être rechargées : le premier contrôle de toutes les règles de départ prend environ cinq minutes. Essai local, passages ordinaires avec une règle de prix : 1 requête, environ 17 lectures et 3 à 5 écritures, soit moins de 10 000 écritures par jour.
- **Temps de calcul non mesuré de façon fiable** : en local, un premier chargement complet semble pouvoir dépasser 10 ms. À mesurer sur Cloudflare avant de s'y fier.
- Vérifié dans Chrome, version de production locale et données réelles : règle ajoutée par un second appareil simulé, alerte du service avec son et notification, lecture partagée, service arrêté puis relancé sans doublon, 390, 1440 et 1920 px sans débordement. Le franchissement a été provoqué en modifiant la mémoire de la règle.
- Non testé : deux vrais appareils, croisement réel constaté par le service, fonctionnement pendant plusieurs jours, Cloudflare.

## Labo 2 pour 1 (15/12/2026)

- Indicateur « Labo 2 pour 1 (1 h / 4 h) », décidé avec l'utilisateur (exception notée dans `CLAUDE.md`). Moteur dans `packages/core/src/lab.ts`, avec tests : 5 méthodes publiques fixées à l'avance (croisement d'EMA, cassure de Donchian, repli RSI dans la tendance, Supertrend, croisement MACD), chacune avec 3 valeurs de réglage (2 pour MACD) et 4 stops (1 à 3 ATR 14), objectif 2 R, une position à la fois, sortie au stop ou à l'objectif, frais par côté.
- Étude sur l'historique Binance (contrat USDT) depuis le 1er janvier 2021, en 1 h et 4 h : réglage choisi sur 2021-2024 (au moins 30 trades), jugé sur 2025 à aujourd'hui. Critère fixé à l'avance : « tient » si le test est positif après frais sur chacune de ses deux moitiés. Tableau de toutes les méthodes, courbe en R, tous les réglages essayés.
- Suivi papier : bouton « Suivre ce réglage en papier » ; trades rejoués sur les bougies Hyperliquid du graphique, dessinés comme BTC5m, tableau de bord sous celui de BTC5m ; seuls les trades entrés après le départ comptent. Réglage gardé dans ce navigateur (`sentinel.lab.paper.v1`).
- Premier résultat (BTC, 15/12/2026, frais 0,045 %) : aucune méthode ne tient. Meilleur test : Donchian 20 en 1 h, +18,3 R sur 306 trades (+0,06 R par trade), mais +31,7 R puis -13,3 R ; ses voisins de réglage sont négatifs. Vérifié dans Chrome (étude, choix d'une ligne, suivi en 1 h), sans débordement.

## Backtest BTC5m (15/12/2026)

- Panneau « Backtest BTC5m » sous le graphique quand BTC5m est coché : rejoue le script sur les 5 000 dernières bougies de 5 min de la plateforme affichée (environ 17 jours sur Hyperliquid), avec les réglages de l'indicateur. Calculs dans `packages/core/src/btc5mBacktest.ts`, avec tests ; chaque signal note sa fin de suivi (`exit`).
- Règles : entrée à la clôture du signal ; sortie au SL ou au TP (SL d'abord si les deux sont touchés dans la même bougie), à la clôture si le suivi s'arrête ou si un signal inverse arrive ; frais par côté réglables (0,045 % par défaut, palier de base « taker » d'Hyperliquid) ; sans glissement de prix. Le trade encore suivi n'est pas compté.
- Affiche : résultat net, trades, taux de gagnants, facteur de profit, moyenne en R, baisse max, gain et perte moyens, meilleur et pire trade, frais, pertes d'affilée, durée moyenne ; courbe du résultat cumulé ; détail par qualité, type et sens ; liste des trades.
- Historique au choix : la plateforme affichée (5 000 bougies), ou 1, 3 ou 6 mois du contrat Binance (BTCUSDT, réglé en USDT, prix différents d'Hyperliquid, signalé à l'écran), lus par pages (`fetchKlineHistory`, avec tests). 6 mois se chargent en 15 s environ.
- « Comparer des variantes » : 10 variantes rejouées sur les mêmes bougies (`btc5mVariants`, avec tests), avec résultat avant frais, frais, net, facteur, baisse max et résultat par moitié de période. Le calcul bloque l'écran environ 3,5 s sur 6 mois. Heure locale des sessions mise en cache par heure UTC.
- Essai sur 6 mois de Binance (18/06 au 15/12/2026) : 4 143 trades, -2 168 USDT avant frais et -178 609 USDT après ; aucune variante positive après frais, ni sur les deux moitiés.
- Premier essai (BTC Hyperliquid, 28/11 au 15/12/2026) : 406 trades, 37,7 % gagnants, -4 553 USDC net dont 7 412 USDC de frais. Vérifié dans Chrome à 390, 1440 et 1920 px, sans débordement.

## Indicateur BTC5m, traduction exacte du script (15/12/2026)

- Décision de l'utilisateur (15/12/2026) : BTC5m reproduit à l'identique son script Pine `BTC5m.pine`, signaux ACHAT / VENTE, entrée, SL, TP et taille compris. Exception notée dans `CLAUDE.md`. Affichage seulement : aucun ordre, aucune connexion à une plateforme. Les autres indicateurs restent neutres.
- Calculs dans `packages/core/src/btc5m.ts`, ligne à ligne et dans l'ordre du script : ranges d'ouverture de Londres et New York (lundi au vendredi, heure locale), range des 12 dernières bougies hors fenêtre, taille en ATR 14, cassures, replis, qualité (dorée, normale, pâle), délai entre signaux, suivi du trade (SL, TP, alerte de temps après 3 bougies, fin du suivi après 24), stop borné entre 0,3 et 1 ATR, objectif 2 R, taille arrondie au pas de 0,00001 BTC pour 50 $ de risque.
- Dessin (`Btc5mPrimitive.ts`) : flèches dorées, vertes, rouges ou grises « ACHAT / VENTE » et « Cassure / Repli », lignes pointillées Entrée / SL / TP avec étiquettes, repères « SL ✗ », « TP ✓ » et « ⏱ 15 min », rectangles dorés « Londres » et « New York », VWAP en points violets, range 1h facultatif. Tableau de bord du script en haut à droite (`Btc5mDashboard.tsx`). EMA 9/26 masquées tant que BTC5m est affiché. Tous les réglages du script dans « Régler les indicateurs », sauf les horaires de session et les couleurs.
- Le calcul tourne sur toutes les unités, comme dans TradingView ; hors 5 min, le tableau affiche « ⚠ passer en 5 min ».
- Différences connues : 1 000 bougies chargées (les états du script partent de la première) ; alertes TradingView (`alert`, `alertcondition`) non reprises ; la tendance s'affiche « - » quelques secondes, le temps de charger l'unité supérieure.
- Installation dans TradingView : code collé dans l'éditeur Pine et vérifié identique au fichier, mais non enregistré (offre gratuite limitée à un script, déjà occupé par « Mon perso »), ni ajouté au graphique.
- Vérifié dans Chrome (BTC Hyperliquid, 5 min) à 390, 1440 et 1920 px, sans débordement. Valeurs non comparées une à une avec TradingView.

## Réglage des indicateurs (15/12/2026)

- Menu « Indicateurs » > « Régler les indicateurs » : périodes et seuils de l'EMA 50, de l'EMA 200, du RSI, du Stoch RSI, de SignalPro et de 5Min (filtres compris), pour les indicateurs cochés. Bouton « Valeurs d'origine » par indicateur. Réglages gardés dans ce navigateur (`sentinel.indicators.settings.v1`), valeurs hors bornes ramenées à l'origine.
- L'EMA 9/26 reste fixe : scanner et alertes la suivent. Les EMA sont limitées à 200 (affichées après 4 × leur période, sur 1 000 bougies chargées) ; une seule courbe par période, même si plusieurs indicateurs la demandent.
- Vérifié dans Chrome (390, 1440, 1920 px, sans débordement) : changement de périodes reporté sur le graphique, la légende et les tableaux, saisie hors bornes refusée avec message, retour aux valeurs d'origine.

## Indicateur 5Min (reprise après repli) (15/12/2026)

- Reprise neutre du script Pine `5Min.pine` de l'utilisateur, en bougies de 5 min seulement (sur les autres intervalles, le tableau invite à passer en 5m et rien n'est tracé). Calculs dans `packages/core/src/fiveMin.ts`, avec tests.
- Tendance 5 min (EMA 50, EMA 9/21, VWAP de la journée UTC) et tendance 15 min (dernière période de 15 min complète face à son EMA 50, reconstituée avec les bougies de 5 min, sans repeint). Flèche jaune « R » à chaque reprise après repli vers l'EMA 9, avec filtres RSI 7, volume et délai de 3 bougies.
- Laissé de côté : achat, vente, entrée, stop, objectifs, break-even, taille de position, risque en dollars, statistiques de trades, restriction horaire. `5Min_Auto.pine` (stratégie qui passe des ordres et prépare des messages pour un robot) n'est pas repris : contraire aux règles du projet.
- Vérifié dans Chrome (BTC Hyperliquid, 5 min et 1 h) à 390, 1440 et 1920 px, sans débordement. Valeurs non comparées une à une avec TradingView.

## Indicateur SignalPro (confluence) (15/12/2026)

- Reprise du script Pine de l'utilisateur (`SignalPro.pine`) dans le graphique Sentinel, menu « Indicateurs ». Calculs dans `packages/core/src/signalPro.ts` (EMA 9/21/200, RSI 14, MACD 12/26/9, ADX et DI 14, ATR 14, filtre de volume facultatif), avec tests.
- Version neutre, à la demande de l'utilisateur et conformément aux règles du projet : état de confluence haussière, baissière ou aucune, sur bougies clôturées ; flèche au début de chaque confluence ; bougies clôturées colorées selon l'état ; tableau sous le graphique. Ni signal d'achat ou de vente, ni entrée, ni stop, ni objectif, ni position.
- Différence avec le script : sans notion de position, une flèche marque chaque début de confluence, même si le script l'aurait ignoré pendant une « position » ouverte.
- Vérifié dans Chrome (BTC Hyperliquid, 1 h) à 390, 1440 et 1920 px, sans débordement. Sur 1 semaine et 1 mois, l'historique ne suffit pas pour l'EMA 200 : le tableau l'indique. Valeurs non comparées une à une avec TradingView.
- Possible ensuite : une règle d'alerte « changement de confluence SignalPro ».

## Prochaine action

Point d'arrêt du 14/12/2026 : lots 1 à 4 livrés sans Telegram, lot 5 prêt en local. `npm run check` passe (391 tests).

À faire ensuite, avec l'accord de l'utilisateur :

0. Avant toute mise en ligne : revue de sécurité de la partie serveur (`security-review`, commit 367e405), puis contrôle d'accessibilité des écrans (`design:accessibility-review`). Ces deux contrôles se font en local.
1. Lot 5, accès : compte Cloudflare gratuit, vérification de Cloudflare Access dans le service, refus d'un visiteur anonyme contrôlé avant toute mise en service.
2. Lot 5, mise en ligne : base et tâche planifiée, mesure des quotas et du temps de calcul, essai des plateformes depuis Cloudflare sans contournement, puis iPhone et partage des autres préférences.
3. Telegram, reporté après le lot 5 à la demande de l'utilisateur.

Côté utilisateur : relancer `npm run dev` (active la surveillance locale), remplacer la clé FRED dans `apps/worker/.dev.vars`, créer un compte Cloudflare gratuit.

À vérifier :

- Lundi 14/12/2026 à 15 h 30 (Paris) : première vraie ouverture de New York pour le briefing.
- Après la mise en ligne : iPhone réel, et réponse de CoinBoss dans Safari. Si l'onglet Liquidations affiche « Total du marché indisponible », le secours OKX et Gate est actif.

Côté utilisateur : régénérer la clé FRED, puis la remplacer dans `apps/worker/.dev.vars`.

Pour reprendre : `npm run maj`, puis `npm run dev`. Une modification locale de `package-lock.json` (lignes `"peer": true` retirées), sans effet connu sur le site, reste volontairement hors des commits.
