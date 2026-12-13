/** Fil d'actualités : publications officielles, classées par mots-clés et regroupées. */

export const NEWS_CATEGORIES = [
  'crypto',
  'exchanges',
  'etf',
  'centralBanks',
  'macro',
  'regulation',
  'government',
  'geopolitics',
  'energy',
  'incident',
] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export const NEWS_CATEGORY_LABEL: Record<NewsCategory, string> = {
  crypto: 'Crypto',
  exchanges: 'Exchanges',
  etf: 'ETF',
  centralBanks: 'Banques centrales',
  macro: 'Macroéconomie',
  regulation: 'Réglementation',
  government: 'Gouvernements',
  geopolitics: 'Géopolitique et conflits',
  energy: 'Pétrole et énergie',
  incident: 'Incidents',
};

export interface NewsItem {
  /** Adresse de la publication originale : identifiant unique. */
  url: string;
  title: string;
  lang: 'en' | 'fr';
  /** ms UTC ; dans le futur pour une maintenance annoncée. */
  time: number;
  source: string;
  categories: NewsCategory[];
}

/** Publication regroupée avec ses doublons parus chez d'autres sources. */
export interface NewsGroup extends NewsItem {
  also: { source: string; url: string }[];
}

/** Mots-clés anglais et français. Un titre reçoit toutes les catégories reconnues. */
const KEYWORDS: [NewsCategory, RegExp][] = [
  [
    'crypto',
    /\b(crypto\w*|bitcoin|btc|ethereum|eth|solana|stablecoins?|tokeni[sz]\w*|blockchain|digital assets?|actifs? numériques?|defi|usdt|usdc)\b/i,
  ],
  ['etf', /\b(etfs?|etps?|exchange[- ]traded (funds?|products?))\b/i],
  [
    'macro',
    /\b(inflation|gdp|pib|unemployment|chômage|payrolls?|consumer (price|spending)|personal income|international trade|tariffs?|droits de douane)\b/i,
  ],
  [
    'centralBanks',
    /\b(monetary policy|politique monétaire|interest rates?|taux directeurs?|fomc|federal reserve|central banks?|banques? centrales?)\b/i,
  ],
  [
    'energy',
    /\b(oil|crude|petroleum|gasoline|natural gas|lng|opec|brent|wti|pétrole|gaz naturel|opep|ormuz|hormuz)\b/i,
  ],
  [
    'geopolitics',
    /\b(wars?|guerres?|sanctions?|ceasefire|cessez-le-feu|missiles?|military|militaires?|conflicts?|conflits?|national security|ukraine|russia|russie|iran|israel|israël|gaza|taiwan|taïwan|hostilit\w+)\b/i,
  ],
  [
    'incident',
    /\b(outages?|degraded|disruptions?|incidents?|hack(ed|s)?|exploits?|breach\w*|suspend(s|ed|ing)?|suspension|delays?|cyberattaques?|cyberattacks?)\b/i,
  ],
];

/** Catégories d'un titre : celles de sa source, puis celles reconnues dans le texte. */
export function categorize(title: string, base: readonly NewsCategory[]): NewsCategory[] {
  const found = KEYWORDS.filter(([, re]) => re.test(title)).map(([c]) => c);
  // « Sanctions » d'un régulateur financier : mesure disciplinaire, pas un conflit.
  const kept = base.includes('regulation') ? found.filter((c) => c !== 'geopolitics') : found;
  return [...new Set([...base, ...kept])];
}

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const words = (title: string) =>
  new Set(
    plain(title)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2),
  );

function similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let common = 0;
  for (const w of a) if (b.has(w)) common += 1;
  const union = a.size + b.size - common;
  return union === 0 ? 0 : common / union;
}

const SAME_STORY_MS = 48 * 3_600_000;
const SAME_STORY = 0.6;

/**
 * Regroupe une même annonce publiée par plusieurs sources (communiqués communs des agences), du
 * plus récent au plus ancien. Deux titres proches d'une même source restent séparés : « suspend »
 * et « rétablit les retraits » sont deux informations différentes.
 */
export function groupNews(items: readonly NewsItem[]): NewsGroup[] {
  const groups: { item: NewsGroup; words: ReadonlySet<string> }[] = [];
  const urls = new Set<string>();
  for (const item of [...items].sort((a, b) => b.time - a.time)) {
    if (urls.has(item.url)) continue;
    urls.add(item.url);
    const w = words(item.title);
    const twin = groups.find(
      (g) =>
        g.item.lang === item.lang &&
        g.item.time - item.time <= SAME_STORY_MS &&
        g.item.source !== item.source &&
        !g.item.also.some((o) => o.source === item.source) &&
        similarity(g.words, w) >= SAME_STORY,
    );
    if (twin) {
      twin.item.also.push({ source: item.source, url: item.url });
      twin.item.categories = [...new Set([...twin.item.categories, ...item.categories])];
    } else groups.push({ item: { ...item, also: [] }, words: w });
  }
  return groups.map((g) => g.item);
}

/** « institutions » : tout sauf les avis de service des exchanges, bien plus nombreux. */
export type NewsFilter = NewsCategory | 'all' | 'institutions';

function matches(item: NewsItem, filter: NewsFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'institutions') return !item.categories.includes('exchanges');
  return item.categories.includes(filter);
}

/** Filtre par catégorie et par mots, tous requis, sans tenir compte des accents ni de la casse. */
export function filterNews<T extends NewsItem>(
  items: readonly T[],
  filter: NewsFilter,
  query: string,
  /** Textes supplémentaires à fouiller, par exemple un titre traduit. */
  extra: (item: T) => string = () => '',
): T[] {
  const terms = plain(query).split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (!matches(item, filter)) return false;
    if (terms.length === 0) return true;
    const text = plain(`${item.title} ${item.source} ${extra(item)}`);
    return terms.every((t) => text.includes(t));
  });
}
