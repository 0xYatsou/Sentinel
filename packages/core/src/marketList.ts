/** Liste des marchés d'une plateforme : catégories, recherche et tri. */

export type MarketCategory = 'crypto' | 'stocks' | 'indices' | 'commodities' | 'other';

export interface MarketListing {
  /** Identifiant natif, par exemple « BTC » ou « xyz:NVDA ». */
  coin: string;
  /** Nom court affiché, sans le préfixe du marché. */
  label: string;
  /** Opérateur du marché quand ce n'est pas la plateforme elle-même. */
  dex: string | null;
  category: MarketCategory;
  /** Levier maximal, nul en spot ou si la plateforme ne le publie pas. */
  maxLeverage: number | null;
  /** Prix en devise de cotation : mark sur Hyperliquid, dernier échange ailleurs. */
  price: number;
  /** Variation sur 24 h glissantes, en prix et en fraction. */
  delta24h: number | null;
  change24h: number | null;
  /** Funding estimé, ramené à 8 heures sans capitalisation (fraction). */
  funding8h: number | null;
  /** Volume 24 h et Open Interest, en devise de cotation. */
  volume24h: number;
  openInterest: number | null;
}

export type MarketSortKey =
  'label' | 'price' | 'change24h' | 'funding8h' | 'volume24h' | 'openInterest';
export interface MarketSort {
  key: MarketSortKey;
  descending: boolean;
}

export type MarketFilter = 'favorites' | 'all' | MarketCategory;

const fold = (s: string) => s.trim().toLowerCase();

function compare(a: MarketListing, b: MarketListing, { key, descending }: MarketSort): number {
  const way = descending ? -1 : 1;
  if (key === 'label') return way * a.label.localeCompare(b.label, 'fr');
  const x = a[key];
  const y = b[key];
  // Une valeur absente reste en fin de liste, quel que soit le sens.
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  return way * (x - y) || b.volume24h - a.volume24h;
}

/**
 * Marchés à afficher. Une recherche porte sur toute la liste, quel que soit l'onglet, et place
 * d'abord les noms qui commencent par le texte saisi.
 */
export function selectMarkets(
  rows: readonly MarketListing[],
  options: {
    query: string;
    filter: MarketFilter;
    favorites: ReadonlySet<string>;
    sort: MarketSort;
  },
): MarketListing[] {
  const { filter, favorites, sort } = options;
  const q = fold(options.query);
  const kept = rows.filter((r) => {
    if (q) return fold(r.label).includes(q) || fold(r.coin).startsWith(q);
    if (filter === 'all') return true;
    return filter === 'favorites' ? favorites.has(r.coin) : r.category === filter;
  });
  const late = (r: MarketListing) => Number(q !== '' && !fold(r.label).startsWith(q));
  return kept.sort((a, b) => late(a) - late(b) || compare(a, b, sort));
}
