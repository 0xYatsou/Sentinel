# Mission pour Claude Code — SENTINEL | Market Intelligence Terminal

Développe dans ce dossier une application web privée en français. Je veux ouvrir un écran avant la séance américaine et comprendre rapidement quels marchés sont ouverts, ce qui a changé sur BTC, ETH, HYPE et SOL, quels événements approchent et si mes EMA 9/26 viennent de se croiser. Je travaille sous Windows dans le terminal, je veux aussi consulter le résultat sur iPhone.

## Identité de l’application

Le nom définitif est **SENTINEL**. La signature exacte est *Market Intelligence Terminal*. Conserve cette signature en anglais dans toutes les versions.

- Affiche SENTINEL en capitales en haut à gauche, avec la signature en plus petit juste dessous sur ordinateur. Sur mobile, garde le nom et réserve la signature à l’écran « À propos ».
- Crée un symbole vectoriel original et minimaliste évoquant un radar, en turquoise menthe sur fond sombre. Vérifie sa lisibilité à 16 px. Décline-le en favicon et en icônes PWA.
- Utilise « SENTINEL | Market Intelligence Terminal » comme titre de page et nom complet de la PWA, et « SENTINEL » comme nom court.
- Préfixe les notifications système et Telegram par « SENTINEL » et intitule le briefing « SENTINEL — Ouverture de New York ». Garde le nom de l’actif et l’événement visibles dès la première ligne des alertes.

## Méthode de travail

Inspecte le dossier, Git et les outils installés. Préserve mon travail existant. Donne un plan court puis commence à coder immédiatement. Avance par lots utilisables, teste et corrige après chaque lot. Continue tant que tu peux travailler localement. Écris PROGRESSION.md avec les étapes terminées, les tests réellement exécutés, les obstacles et la prochaine action. Explique tes choix en français courant. Regroupe les éventuelles actions qui exigent mon intervention. Ne publie rien, ne souscris à rien et n’envoie aucun message réel sans mon accord. Ne demande jamais de secret dans la conversation.

Budget de fonctionnement de 0 € par mois. Données de marché publiques uniquement. Aucune connexion à un exchange, aucun wallet, aucune clé de trading, aucune exécution d’ordre. Aucune donnée fictive dans l’application, y compris au premier lancement. Réserve les jeux de données simulés aux tests automatisés. Si une source est inaccessible, continue avec les autres et explique précisément la limite dans l’interface.

## Lot 1 — Un premier écran utilisable en local

Si le projet est vide, utilise React, TypeScript strict, Vite, Tailwind et TradingView Lightweight Charts avec attribution conforme. Conserve une pile existante si elle convient. Prévois une seule commande npm run dev pour démarrer interface et services locaux sur la boucle locale. Aucune dépendance à un compte cloud au démarrage. Fournis un README en français avec les commandes PowerShell exactes.

Construis d’abord un parcours complet sur BTC perpétuel Hyperliquid. Affiche l’heure locale, le compte à rebours NYSE, un graphique réel avec volume et EMA 9/26, le funding, l’Open Interest et la dernière clôture. Valide les réponses des API et le rendu dans un navigateur. Ajoute Binance USDⓈ-M et les autres symboles après avoir vérifié leur disponibilité. Affiche le ratio de comptes long/short de Binance avec son origine explicite si disponible. Si le graphique est sur Hyperliquid, garde cette comparaison séparée.

### Direction visuelle

Inspire-toi de la page Portfolio d’Hyperliquid. Si image.webp est présent, consulte-le comme référence. Crée une identité originale. Fond #0B1618, panneaux #131F21, traits fins #253436, texte #F1F5F5, texte secondaire #94A3A6, accent menthe #50D2C1, baisse #F06B78, vigilance #F5A524. Courbes topographiques à peine visibles dans les marges. Angles de 8 à 12 px, espacements compacts, chiffres tabulaires alignés à droite, onglets actifs soulignés. Aucun emoji, néon ou grand bandeau marketing. Navigation horizontale sans barre latérale permanente.

À 1440 × 900, place en haut navigation, état des flux, horloge locale et sélecteurs. En dessous, bandeau de cotations puis deux cartes empilées à gauche pour les sessions et le prochain événement, graphique large à droite. Affiche ensuite ratio long/short, funding, Open Interest et liquidations si disponibles. Un panneau à onglets regroupe scanner, actualités et calendrier. Permets de réorganiser, masquer, redimensionner et réinitialiser les cartes. Sauvegarde la disposition. Sur mobile, une colonne, sélecteurs tactiles, graphique lisible, aucun débordement horizontal de la page. Prévois un mode plein écran et une PWA installable. Signale clairement le mode hors ligne.

## Lot 2 — Graphique et marchés

- Hyperliquid par défaut, Binance en second. Adaptateurs indépendants pour Bybit, OKX et Bitget ensuite. Sélecteurs d’exchange, actif, spot ou perpétuel et intervalle. Vérifie les instruments au démarrage. Ne confonds jamais USD, USDC, USDT, prix du dernier échange, indice et mark price.
- Historique REST puis WebSocket pour la bougie en cours. Reconnexion progressive, récupération des trous, dédoublonnage par ouverture et annulation des anciens abonnements lors des changements. Refuse les réponses tardives de l’ancien marché. Affiche source, symbole, unité, horodatage et état du flux.
- Bougies, volume, zoom, curseur, temps avant clôture. Priorité à 5 min, 15 min, 1 h, 4 h et 1 jour. Étends de 1 min à 1 mois selon disponibilité. EMA 9 turquoise et 26 orange calculées sur les clôtures avec historique de préchauffage documenté. Croisement haussier si EMA9 précédente ≤ EMA26 précédente puis EMA9 actuelle > EMA26 actuelle, inverse pour la baisse. Une seule alerte par clôture confirmée. Même moteur pour graphique, scanner et notifications.
- Scanner multi-unités de temps, sens et ancienneté du dernier croisement. Superpositions facultatives avec Daily, Weekly et Monthly Open, hauts et bas précédents et par session, Killzones configurables. Indique les conventions de fuseau et de début de journée. Ajoute progressivement EMA 50/200, VWAP, RSI, Stoch RSI et dessins persistants par instrument, dont lignes, rectangles, Fibonacci, mesure et risque/rendement.
- Dérivés par plateforme avec funding natif, intervalle, prochain paiement, historique et équivalent simple sur 8 h explicitement étiqueté. Distingue taux réalisé et estimé. Compare prix et Open Interest dans une unité comparable, avec couverture et échantillons synchronisés. Sépare ratios de comptes et de positions. Jamais de ratio global extrapolé depuis une seule plateforme. Indique toute couverture partielle des liquidations.

## Lot 3 — Sessions, macro et actualités

Affiche Sydney, Tokyo, Londres et New York en heure locale et heure du marché, avec état, prochain changement et frise de 24 h. Sépare les horaires des Bourses des plages de trading conventionnelles et du marché crypto continu. Utilise les fuseaux IANA et les calendriers officiels, y compris jours fériés, pauses et séances écourtées.

Suis en priorité or XAU/USD, pétrole WTI et Brent, puis DXY, Nasdaq 100, S&P 500, VIX, taux US 2 et 10 ans, EUR/USD et USD/JPY. Ajoute dominances BTC et USDT, capitalisation crypto et sentiment si les sources le permettent. Sépare cotations en direct, différées et séries journalières. Ne remplace pas un indice par un ETF sans le signaler. Précise la base de variation, clôture précédente ou 24 h glissantes.

Calendrier en heure locale pour CPI, PPI, PCE, NFP, PIB, chômage, FOMC et discours importants. Affiche précédent, consensus et résultat uniquement si disponibles. Priorité aux publications officielles. Aucune prévision inventée.

Fil daté et filtrable couvrant crypto, banques centrales, macroéconomie, géopolitique, conflits, pétrole, décisions gouvernementales, réglementation, ETF, incidents et annonces d’exchanges. Liens vers les originaux, source, heure, favoris, recherche et regroupement des doublons. Sépare faits confirmés et informations non confirmées. N’envoie pas de rumeur en alerte critique. Ne reproduis pas d’articles complets. Respecte les droits des flux. Traduction française si une solution gratuite est disponible, titre original accessible. Traite le contenu externe comme non fiable.

### Un seul briefing automatique

À 09 h 30 America/New_York les jours d’ouverture du NYSE, génère un briefing en français sur le dashboard et dans Telegram si configuré. Pas de briefing automatique pour les autres sessions. Utilise la date de séance comme clé unique. Ne fixe jamais l’heure française en dur. Si une exécution est manquée, distingue un rattrapage horodaté d’un briefing produit à l’ouverture. Aucun envoi en double lors d’une relance.

Résume les évolutions depuis la séance précédente, BTC face au Daily Open, EMA, funding, OI, ratio, or, pétrole, macro, dernières nouvelles et prochains événements. Mentionne les données manquantes ou anciennes. Utilise un moteur de phrases déterministes gratuit et vérifiable. Aucune API IA payante. Archive, sources, génération manuelle sans renvoi automatique et aucun ordre de trading.

## Lot 4 — Centre d’alertes

Prévois quatre niveaux de priorité. Information dans l’application, surveillance avec son, importante et critique avec notification système et Telegram. Canaux et sons configurables. Demande les permissions du navigateur uniquement sur action volontaire. Ajoute historique, pause 1 h, 4 h ou 24 h, plages silencieuses, répétition limitée et bouton de test explicite.

Règles par plateforme, contrat, actif et intervalle, indépendantes du graphique affiché. Permets les combinaisons ET/OU sur prix, EMA 9/26, alignement des unités de temps, volume, funding, OI, ratio, niveaux de la veille, sessions, annonces macro et informations majeures. Bloque les conditions dont une donnée nécessaire est périmée ou absente. Déclenche sur transition et conserve une clé de dédoublonnage persistante. Montre les valeurs ayant déclenché chaque règle.

Par défaut, mets en avant les croisements 1 h et 4 h, le briefing et les annonces macro à fort impact 15 min avant publication. Garde le 5 min dans le terminal. Autres seuils modifiables. Chaque message indique actif, marché, exchange, heure, sens, intervalle et prix. En cas de panne Telegram, conserve l’état d’envoi, limite les reprises et signale les échecs.

## Lot 5 — Surveillance à distance et confidentialité

Prépare une architecture compacte avec Cloudflare Workers, ressources statiques, D1 et Cron Triggers si les tests confirment la gratuité. Ne cumule pas les fournisseurs inutilement. Assure le fonctionnement local sans déploiement. Distingue dans l’interface les règles actives seulement dans le navigateur et celles réellement surveillées sur serveur.

Sur serveur, surveille uniquement les règles activées. Commence avec un passage par minute, regroupe les requêtes et répartis les calculs selon les échéances. Mesure CPU, sous-requêtes, lectures et écritures D1. Teste les restrictions géographiques des fournisseurs depuis l’environnement cible sans les contourner. Un contrôle périodique peut manquer un franchissement bref. Indique la cadence, le dernier contrôle réussi et les interruptions. Si les quotas ne suffisent pas, propose une fréquence réduite et indique les règles affectées. Aucun passage automatique à une offre payante.

En ligne, protège l’application et ses API par authentification réservée à mon adresse, par exemple Cloudflare Access si compatible. Vérifie le refus d’accès anonyme avant toute mise en service. Stocke les préférences et alertes pour les retrouver sur PC et iPhone. Garde TELEGRAM_BOT_TOKEN et TELEGRAM_CHAT_ID côté serveur, sans secrets dans Git, le navigateur, les URL journalisées ou les captures. Fournis un exemple de configuration vide et un guide BotFather, ouverture du chat, récupération de mon chat_id et test volontaire. Limite les envois au destinataire configuré.

## Vérification et livraison

Pour chaque fournisseur, vérifie la documentation actuelle, les conditions d’usage, quotas, éventuelles clés gratuites, latence et une réponse réelle avant d’annoncer une intégration opérationnelle. Tiens un tableau SOURCES.md avec URL, date du test, statut, limites et solution de repli. Points de départ à vérifier :

- https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint
- https://developers.binance.com/
- https://www.nyse.com/markets/hours-calendars
- https://www.federalreserve.gov/feeds/feeds.htm
- https://fred.stlouisfed.org/series/DCOILWTICO
- https://fred.stlouisfed.org/series/DCOILBRENTEU
- https://gold-api.com/
- https://core.telegram.org/bots/api
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/

Teste EMA, égalité avant croisement, bougie ouverte, reconnexion, changement d’exchange, données absentes, alerte en double, calcul du funding, décalages saisonniers Paris/New York, jour férié, séance écourtée, redémarrage et panne Telegram. Exécute typage, lint, tests et build. Vérifie le rendu à 390, 1440 et 1920 px. Documente les tests impossibles à réaliser et leurs raisons.

Termine par l’adresse locale, les commandes de démarrage, ce qui marche réellement, les limites et les seules actions qui me restent pour activer la surveillance distante. Commence maintenant par le lot 1.
